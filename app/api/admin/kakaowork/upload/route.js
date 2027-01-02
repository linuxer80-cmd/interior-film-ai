import { kakaoworkAdmin, kakaoworkJson, kakaoworkError, connectionRow, publicConnection } from '../../../../../lib/kakaoworkServer';
import { createDraftFromUploads, listDrafts } from '../../../../../lib/kakaoworkContent';

export const runtime = 'nodejs';
export const maxDuration = 60;

export async function POST(request) {
  try {
    const { db, companyId } = await kakaoworkAdmin(request);
    const form = await request.formData();
    const note = String(form.get('note') || '').slice(0, 1000);
    const uploads = form.getAll('photos').filter((f) => f && typeof f.arrayBuffer === 'function').slice(0, 10);
    if (!uploads.length && !note.trim()) {
      return kakaoworkJson({ error: '사진이나 메모를 넣어주세요.' }, 400);
    }
    const files = [];
    for (const file of uploads) {
      files.push({ name: file.name || 'photo.jpg', type: file.type || '', buffer: Buffer.from(await file.arrayBuffer()) });
    }
    const created = await createDraftFromUploads(db, companyId, note, files);
    const connection = publicConnection(await connectionRow(db, companyId), new URL(request.url).origin);
    return kakaoworkJson({ ...connection, createdDraftId: created.draftId, drafts: await listDrafts(db, companyId) });
  } catch (e) {
    return kakaoworkError(e);
  }
}
