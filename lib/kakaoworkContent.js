import { extractAttachments, safePhotoName, draftFromNote } from './kakaoworkDraft.mjs';

const BUCKET = 'kakaowork-content';
const MAX_BYTES = 20 * 1024 * 1024;

// On a verified callback with photo attachments: download immediately
// (the URL may expire), store per company, and create an editable draft.
// Failures are recorded on the draft row instead of failing the callback.
export async function ingestKakaoworkPhotos(db, companyId, payload, fetchImpl = fetch) {
  const attachments = extractAttachments(payload);
  if (!attachments.length) return null;
  const note = typeof payload?.text === 'string' ? payload.text.slice(0, 1000) : '';
  const draft = draftFromNote(note, attachments.length);
  const { data: row, error } = await db
    .from('kakaowork_content_drafts')
    .insert({
      company_id: companyId,
      note,
      photo_status: 'downloading',
      blog_title: draft.blogTitle,
      blog_body: draft.blogBody,
      instagram_caption: draft.instagramCaption,
    })
    .select('id')
    .single();
  if (error) throw error;

  const paths = [];
  const errors = [];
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
    } catch (e) {
      errors.push(`${a.fileName}: ${e?.message || 'failed'}`.slice(0, 200));
    }
  }

  await db
    .from('kakaowork_content_drafts')
    .update({
      photo_paths: paths,
      photo_status: paths.length ? (errors.length ? 'partial' : 'stored') : 'failed',
      photo_error: errors.length ? errors.join('; ').slice(0, 500) : null,
      updated_at: new Date().toISOString(),
    })
    .eq('id', row.id);
  return { draftId: row.id, stored: paths.length, failed: errors.length };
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
    let photoUrls = [];
    if (paths.length) {
      const { data: signed } = await db.storage.from(BUCKET).createSignedUrls(paths, 3600);
      photoUrls = (signed || []).map((s) => s.signedUrl).filter(Boolean);
    }
    drafts.push({
      id: row.id,
      note: row.note,
      photoStatus: row.photo_status,
      photoError: row.photo_error,
      photoUrls,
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
