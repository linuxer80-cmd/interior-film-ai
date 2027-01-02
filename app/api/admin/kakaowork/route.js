import {
  kakaoworkAdmin,
  kakaoworkJson,
  kakaoworkError,
  connectionRow,
  publicConnection,
  connectKakaowork,
} from '../../../../lib/kakaoworkServer';
import { listDrafts, updateDraft } from '../../../../lib/kakaoworkContent';

export const runtime = 'nodejs';
export const maxDuration = 60;

export async function GET(request) {
  const accessCheck = new URL(request.url).searchParams.get('access') === '1';
  try {
    const { db, companyId } = await kakaoworkAdmin(request);
    if (accessCheck) return kakaoworkJson({ allowed: true, companyId });
    const connection = publicConnection(await connectionRow(db, companyId), new URL(request.url).origin);
    const drafts = await listDrafts(db, companyId).catch(() => []);
    return kakaoworkJson({ ...connection, drafts });
  } catch (e) {
    if (accessCheck && e.kakaoworkNotAllowed) return kakaoworkJson({ allowed: false });
    return kakaoworkError(e);
  }
}

export async function POST(request) {
  try {
    const { db, companyId } = await kakaoworkAdmin(request);
    if (Number(request.headers.get('content-length')) > 60000) {
      return kakaoworkJson({ error: '요청이 너무 큽니다.' }, 413);
    }
    const body = await request.json();
    const origin = new URL(request.url).origin;
    if (body.action === 'connect') {
      const appKey = typeof body.appKey === 'string' ? body.appKey.trim() : '';
      if (appKey.length < 8 || appKey.length > 4096) {
        return kakaoworkJson({ error: 'App Key를 확인해주세요.' }, 400);
      }
      return kakaoworkJson(publicConnection(await connectKakaowork(db, companyId, appKey), origin));
    }
    if (body.action === 'disconnect') {
      const { error } = await db.from('kakaowork_connections').delete().eq('company_id', companyId);
      if (error) throw error;
      return kakaoworkJson({ connected: false });
    }
    if (body.action === 'update-draft') {
      await updateDraft(db, companyId, body);
      const connection = publicConnection(await connectionRow(db, companyId), origin);
      return kakaoworkJson({ ...connection, drafts: await listDrafts(db, companyId) });
    }
    return kakaoworkJson({ error: '지원하지 않는 작업입니다.' }, 400);
  } catch (e) {
    return kakaoworkError(e);
  }
}
