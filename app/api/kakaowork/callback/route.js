export const runtime = 'nodejs';

// KakaoWork callbacks are per company: /api/kakaowork/callback/{callback_token}.
// The token is issued when a company admin registers their bot App Key in
// /admin/kakaowork. This bare path only answers health checks.
export async function GET() {
  return Response.json(
    { success: true, service: 'kakaowork-callback' },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}

export async function POST() {
  return Response.json(
    { success: false, error: '업체별 콜백 주소를 사용해주세요.' },
    { status: 400, headers: { 'Cache-Control': 'no-store' } },
  );
}
