import { kakaoworkAdmin, kakaoworkError } from '../../../../../lib/kakaoworkServer';
import { getDraftPhoto } from '../../../../../lib/kakaoworkContent';

export const runtime = 'nodejs';

export async function GET(request) {
  try {
    const { db, companyId } = await kakaoworkAdmin(request);
    const params = new URL(request.url).searchParams;
    const photo = await getDraftPhoto(db, companyId, params.get('draft'), Number(params.get('index')));
    if (!photo) return Response.json({ error: '사진을 찾을 수 없습니다.' }, { status: 404 });
    const download = params.get('download') === '1';
    return new Response(photo.blob, {
      headers: {
        'Content-Type': photo.blob.type || 'image/jpeg',
        'Content-Disposition': `${download ? 'attachment' : 'inline'}; filename="${photo.fileName}"`,
        'Cache-Control': 'private, no-store',
      },
    });
  } catch (e) {
    return kakaoworkError(e);
  }
}
