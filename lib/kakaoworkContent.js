import { extractAttachments, safePhotoName, draftFromNote, dedupeKeyFor, payloadMeta, coverIndexFor, orderedPhotoIndexes } from './kakaoworkDraft.mjs';
import { writeDraft } from './kakaoworkAiWrite.mjs';
import { withServerAiContext } from './aiQuota.js';

// Draft writing is server-initiated (app upload / KakaoWork callback), so
// it has no signed proxy AI context. Declare the company so the quota
// fetch reserves usage instead of rejecting with AI_QUOTA_UNAVAILABLE.
// Reuses the existing help_chat quota feature (no new DB quota rows).
const writeDraftForCompany = (companyId, note, images) =>
  withServerAiContext({ companyId, feature: 'help_chat' }, () => writeDraft(note, images));

const BUCKET = 'kakaowork-content';
const MAX_BYTES = 20 * 1024 * 1024;

const NOTE_WINDOW_MS = 10 * 60 * 1000;

async function recentDraft(db, companyId, meta, statuses) {
  if (!meta.conversationId && !meta.userId) return null;
  let q = db.from('kakaowork_content_drafts').select('*')
    .eq('company_id', companyId).in('status', statuses)
    .gte('created_at', new Date(Date.now() - NOTE_WINDOW_MS).toISOString())
    .order('created_at', { ascending: false }).limit(5);
  const { data } = await q;
  return (data || []).find((r) =>
    (meta.conversationId && r.conversation_id === meta.conversationId) ||
    (meta.userId && r.react_user_id === meta.userId)) || null;
}

async function storedImages(db, row) {
  const images = [];
  for (const path of (Array.isArray(row.photo_paths) ? row.photo_paths : []).slice(0, 6)) {
    try {
      const { data } = await db.storage.from(BUCKET).download(path);
      if (data) images.push({ buffer: Buffer.from(await data.arrayBuffer()), type: data.type || 'image/jpeg' });
    } catch { /* vision is best-effort */ }
  }
  return images;
}

async function applyNote(db, row, note) {
  const draft = await writeDraftForCompany(row.company_id, note, await storedImages(db, row));
  const photoCount = Array.isArray(row.photo_paths) ? row.photo_paths.length : 0;
  await db.from('kakaowork_content_drafts').update({
    note, blog_title: draft.blogTitle, blog_body: draft.blogBody,
    instagram_caption: draft.instagramCaption,
    // Keep a cover the user already picked; otherwise take the AI pick.
    ...(row.cover_photo_index == null
      ? { cover_photo_index: coverIndexFor(photoCount, draft.coverPhotoIndex) }
      : {}),
    status: draft.needsNote ? 'needs_note' : 'draft',
    updated_at: new Date().toISOString(),
  }).eq('id', row.id);
  return draft;
}

// Text-only callback: attach the memo to the recent photo draft from the
// same conversation/user, or park it for the next photo bundle.
export async function ingestKakaoworkText(db, companyId, payload) {
  const meta = payloadMeta(payload);
  if (!meta.text) return null;
  const target = await recentDraft(db, companyId, meta, ['needs_note', 'draft']);
  if (target && !target.note) {
    await applyNote(db, target, meta.text);
    return { draftId: target.id, attached: true };
  }
  if (target) return { draftId: target.id, attached: false };
  const { data: row, error } = await db.from('kakaowork_content_drafts').insert({
    company_id: companyId, note: meta.text, photo_status: 'awaiting_photos',
    status: 'awaiting_photos', conversation_id: meta.conversationId, react_user_id: meta.userId,
  }).select('id').single();
  if (error) throw error;
  return { draftId: row.id, attached: false, awaitingPhotos: true };
}

// On a verified callback with photo attachments: download immediately
// (the URL may expire), store per company, and create an editable draft.
// Redelivered callbacks with the same attachments return the first draft.
export async function ingestKakaoworkPhotos(db, companyId, payload, fetchImpl = fetch) {
  const attachments = extractAttachments(payload);
  if (!attachments.length) return null;
  const meta = payloadMeta(payload);
  const dedupeKey = dedupeKeyFor(attachments);
  const { data: existing } = await db.from('kakaowork_content_drafts')
    .select('id, photo_paths, status').eq('company_id', companyId)
    .eq('dedupe_key', dedupeKey).maybeSingle();
  if (existing) {
    return { draftId: existing.id, stored: (existing.photo_paths || []).length, failed: 0, duplicate: true, needsNote: existing.status === 'needs_note' };
  }
  let note = meta.text;
  let parked = null;
  if (!note) {
    parked = await recentDraft(db, companyId, meta, ['awaiting_photos']);
    if (parked?.note) note = parked.note;
  }
  const draft = draftFromNote(note, attachments.length);
  const { data: row, error } = await db
    .from('kakaowork_content_drafts')
    .insert({
      company_id: companyId,
      note,
      dedupe_key: dedupeKey,
      conversation_id: meta.conversationId,
      react_user_id: meta.userId,
      photo_status: 'downloading',
      status: draft.needsNote ? 'needs_note' : 'draft',
      blog_title: draft.blogTitle,
      blog_body: draft.blogBody,
      instagram_caption: draft.instagramCaption,
    })
    .select('id')
    .single();
  if (error) {
    // Unique dedupe index: a concurrent redelivery won the insert.
    if (error.code === '23505') return { draftId: null, stored: 0, failed: 0, duplicate: true, needsNote: !note };
    throw error;
  }
  if (parked) await db.from('kakaowork_content_drafts').delete().eq('id', parked.id);

  const paths = [];
  const errors = [];
  const buffers = [];
  for (let i = 0; i < attachments.length; i += 1) {
    const a = attachments[i];
    try {
      if (a.fileSize && a.fileSize > MAX_BYTES) throw Error('file too large');
      let response = null;
      for (let attempt = 0; attempt < 2 && !response?.ok; attempt += 1) {
        response = await fetchImpl(a.downloadUrl);
      }
      if (!response?.ok) throw Error(`download ${response?.status || 'failed'}`);
      const buffer = Buffer.from(await response.arrayBuffer());
      if (!buffer.length || buffer.length > MAX_BYTES) throw Error('invalid size');
      const path = `${companyId}/${row.id}/${safePhotoName(a.fileName, i)}`;
      const contentType = response.headers.get('content-type') || 'image/jpeg';
      const { error: upError } = await db.storage.from(BUCKET).upload(path, buffer, {
        contentType: contentType.startsWith('image/') ? contentType : 'image/jpeg',
        upsert: true,
      });
      if (upError) throw upError;
      paths.push(path);
      buffers.push({ buffer, type: contentType });
    } catch (e) {
      errors.push(`${a.fileName}: ${e?.message || 'failed'}`.slice(0, 200));
    }
  }

  const written = note ? await writeDraftForCompany(companyId, note, buffers) : draft;
  await db
    .from('kakaowork_content_drafts')
    .update({
      photo_paths: paths,
      photo_status: paths.length ? (errors.length ? 'partial' : 'stored') : 'failed',
      photo_error: errors.length ? errors.join('; ').slice(0, 500) : null,
      cover_photo_index: coverIndexFor(paths.length, written.coverPhotoIndex),
      blog_title: written.blogTitle, blog_body: written.blogBody,
      instagram_caption: written.instagramCaption,
      updated_at: new Date().toISOString(),
    })
    .eq('id', row.id);
  return { draftId: row.id, stored: paths.length, failed: errors.length, needsNote: draft.needsNote === true };
}

export async function listDrafts(db, companyId) {
  const { data, error } = await db
    .from('kakaowork_content_drafts')
    .select('*')
    .eq('company_id', companyId)
    .order('created_at', { ascending: false })
    .limit(30);
  if (error) throw error;
  const drafts = [];
  for (const row of data || []) {
    const paths = Array.isArray(row.photo_paths) ? row.photo_paths : [];
    // Serve photos through the authenticated admin route instead of signed
    // storage URLs: signing failures were silently swallowed here and the
    // admin page showed broken images with no way to download the files.
    const photoUrls = paths.map((_, i) => `/api/admin/kakaowork/photo?draft=${row.id}&index=${i}`);
    const coverIndex = coverIndexFor(paths.length, row.cover_photo_index);
    drafts.push({
      id: row.id,
      note: row.note,
      photoStatus: row.photo_status,
      photoError: row.photo_error,
      photoUrls,
      coverIndex,
      coverPhotoUrl: coverIndex === null ? null : photoUrls[coverIndex],
      // Cover first: blog temp-save inserts photos in this order so the
      // cover becomes the post's representative (title) image.
      orderedPhotoUrls: orderedPhotoIndexes(paths.length, row.cover_photo_index).map((i) => photoUrls[i]),
      blogTitle: row.blog_title,
      blogBody: row.blog_body,
      instagramCaption: row.instagram_caption,
      status: row.status,
      createdAt: row.created_at,
    });
  }
  return drafts;
}

export async function updateDraft(db, companyId, body) {
  const id = String(body.id || '');
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw Object.assign(Error('초안을 찾을 수 없습니다.'), { status: 400, publicMessage: '초안을 찾을 수 없습니다.' });
  const patch = { updated_at: new Date().toISOString() };
  if (typeof body.blogTitle === 'string') patch.blog_title = body.blogTitle.slice(0, 300);
  if (typeof body.blogBody === 'string') patch.blog_body = body.blogBody.slice(0, 20000);
  if (typeof body.instagramCaption === 'string') patch.instagram_caption = body.instagramCaption.slice(0, 5000);
  if (body.status === 'approved' || body.status === 'draft') patch.status = body.status;
  if (body.coverPhotoIndex !== undefined) {
    const { data: row } = await db.from('kakaowork_content_drafts')
      .select('photo_paths').eq('id', id).eq('company_id', companyId).maybeSingle();
    const count = Array.isArray(row?.photo_paths) ? row.photo_paths.length : 0;
    const pick = Number(body.coverPhotoIndex);
    if (!row || !Number.isInteger(pick) || pick < 0 || pick >= count) {
      throw Object.assign(Error('대표사진을 찾을 수 없습니다.'), { status: 400, publicMessage: '대표사진을 찾을 수 없습니다.' });
    }
    patch.cover_photo_index = pick;
  }
  const { data, error } = await db
    .from('kakaowork_content_drafts')
    .update(patch)
    .eq('id', id)
    .eq('company_id', companyId)
    .select('id')
    .maybeSingle();
  if (error) throw error;
  if (!data) throw Object.assign(Error('초안을 찾을 수 없습니다.'), { status: 404, publicMessage: '초안을 찾을 수 없습니다.' });
}

export async function getDraftPhoto(db, companyId, draftId, index) {
  if (!/^[0-9a-f-]{36}$/i.test(String(draftId || '')) || !Number.isInteger(index) || index < 0) return null;
  const { data: row, error } = await db.from('kakaowork_content_drafts')
    .select('photo_paths').eq('id', draftId).eq('company_id', companyId).maybeSingle();
  if (error) throw error;
  const path = Array.isArray(row?.photo_paths) ? row.photo_paths[index] : null;
  if (!path || !path.startsWith(`${companyId}/`)) return null;
  const { data, error: dlError } = await db.storage.from(BUCKET).download(path);
  if (dlError || !data) return null;
  return { blob: data, fileName: path.split('/').pop() || 'photo.jpg' };
}

// App-native upload path (primary): admin uploads photos + memo in the app,
// stored the same way as KakaoWork-received photos, same draft generation.
export async function createDraftFromUploads(db, companyId, note, files) {
  const list = (files || []).slice(0, 10);
  const draft = await writeDraftForCompany(companyId, note, list.map((f) => ({ buffer: f.buffer, type: f.type })));
  const { data: row, error } = await db.from('kakaowork_content_drafts').insert({
    company_id: companyId,
    note: String(note || '').slice(0, 1000),
    photo_status: 'downloading',
    status: draft.needsNote ? 'needs_note' : 'draft',
    blog_title: draft.blogTitle,
    blog_body: draft.blogBody,
    instagram_caption: draft.instagramCaption,
  }).select('id').single();
  if (error) throw error;
  const paths = [];
  const errors = [];
  for (let i = 0; i < list.length; i += 1) {
    const file = list[i];
    try {
      if (!file.buffer?.length || file.buffer.length > MAX_BYTES) throw Error('invalid size');
      const path = `${companyId}/${row.id}/${safePhotoName(file.name, i)}`;
      const { error: upError } = await db.storage.from(BUCKET).upload(path, file.buffer, {
        contentType: file.type?.startsWith('image/') ? file.type : 'image/jpeg',
        upsert: true,
      });
      if (upError) throw upError;
      paths.push(path);
    } catch (e) {
      errors.push(`${file.name}: ${e?.message || 'failed'}`.slice(0, 200));
    }
  }
  await db.from('kakaowork_content_drafts').update({
    photo_paths: paths,
    photo_status: paths.length ? (errors.length ? 'partial' : 'stored') : 'failed',
    photo_error: errors.length ? errors.join('; ').slice(0, 500) : null,
    cover_photo_index: coverIndexFor(paths.length, draft.coverPhotoIndex),
    updated_at: new Date().toISOString(),
  }).eq('id', row.id);
  return { draftId: row.id, stored: paths.length, failed: errors.length };
}
