import { createClient } from '@supabase/supabase-js';
import { checkCallbackAuth, redactPayload, summarizeCallback } from '../../../../../lib/kakaoworkCallback.mjs';
import { decryptAppKey, companySlug } from '../../../../../lib/kakaoworkServer';
import { canUseKakaowork } from '../../../../../lib/kakaoworkAccess.mjs';
import { ingestKakaoworkPhotos, ingestKakaoworkText } from '../../../../../lib/kakaoworkContent';

export const runtime = 'nodejs';

// Per-company KakaoWork callback: /api/kakaowork/callback/{callback_token}.
// The token identifies which company's bot this is; the signature is then
// verified with that company's own App Key (decrypted server-side only).
function serviceDb() {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) return null;
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export async function GET() {
  return Response.json(
    { success: true, service: 'kakaowork-callback' },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}

export async function POST(request, { params }) {
  const { token } = await params;
  const db = serviceDb();
  if (!db) return Response.json({ success: false, error: 'server not configured' }, { status: 500 });

  const { data: connection, error: lookupError } = await db
    .from('kakaowork_connections')
    .select('*')
    .eq('callback_token', token)
    .maybeSingle();
  if (lookupError || !connection) {
    return Response.json({ success: false, error: 'unknown callback' }, { status: 404 });
  }
  // Content-writing is limited to allow-listed companies for now.
  const slug = await companySlug(db, connection.company_id).catch(() => null);
  if (!canUseKakaowork(slug)) {
    return Response.json({ success: false, error: 'unknown callback' }, { status: 404 });
  }

  const raw = await request.text().catch(() => '');
  if (raw.length > 1024 * 1024) {
    return Response.json({ success: false, error: 'payload too large' }, { status: 413 });
  }
  let payload = {};
  if (raw) {
    try {
      payload = JSON.parse(raw);
    } catch {
      return Response.json({ success: false, error: 'invalid json' }, { status: 400 });
    }
  }

  let appKey = null;
  try {
    appKey = decryptAppKey(connection);
  } catch {
    console.error('kakaowork app key decrypt failed for company', connection.company_id);
  }
  const authStatus = await checkCallbackAuth(request.headers.get('authorization'), appKey);
  if (authStatus === 'invalid') {
    return Response.json({ success: false, error: 'invalid signature' }, { status: 401 });
  }

  const summary = summarizeCallback(payload);
  let stored = false;
  try {
    const { error } = await db.from('kakaowork_callback_events').insert({
      company_id: connection.company_id,
      event_type: summary.eventType,
      react_user_id: summary.reactUserId,
      conversation_id: summary.conversationId,
      message_id: summary.messageId,
      action_name: summary.actionName,
      auth_status: authStatus,
      payload: redactPayload(payload),
    });
    if (error) throw error;
    stored = true;
    await db
      .from('kakaowork_connections')
      .update({ last_event_at: new Date().toISOString() })
      .eq('company_id', connection.company_id);
  } catch (error) {
    console.error('kakaowork callback store failed', error?.code || error?.message || 'unknown');
  }

  // Verified photo callbacks become editable blog/Instagram drafts.
  let draft = null;
  if (authStatus === 'verified') {
    try {
      draft = await ingestKakaoworkPhotos(db, connection.company_id, payload);
      if (!draft) draft = await ingestKakaoworkText(db, connection.company_id, payload);
    } catch (error) {
      console.error('kakaowork photo ingest failed', error?.code || error?.message || 'unknown');
    }
  }

  if (summary.eventType === 'request_modal') {
    return Response.json(
      {
        view: {
          title: '현장 사진 보내기',
          accept: '전송하기',
          decline: '취소',
          value: 'content-photo',
          blocks: [
            { type: 'label', text: '현장 정보(지역·부위·필름)를 적어주세요. 사진은 채팅방에 올려주세요.' },
            { type: 'input', name: 'note', required: false, placeholder: '예: 청라 싱크대 상하부장, 영림 PS170' },
          ],
        },
      },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  }

  return Response.json(
    {
      success: true,
      stored,
      text: draft?.needsNote
        ? '사진을 받았습니다. 지역·부위·필름 메모를 이 방에 보내주시면 글 초안을 완성하겠습니다. 예: 청라 싱크대 상하부장, 영림 PS170'
        : draft?.awaitingPhotos
          ? '메모를 받았습니다. 현장 사진을 이 방에 올려주시면 글 초안을 만들겠습니다.'
          : draft?.attached
            ? '메모를 사진 초안에 반영했습니다. 앱 관리자 화면에서 확인해주세요.'
            : draft
              ? `사진 ${draft.stored}장을 받아 블로그·인스타그램 글 초안을 만들었습니다. 앱 관리자 화면에서 확인해주세요.`
              : '받았습니다. 현장 사진과 정보를 확인해 블로그·인스타그램 글 준비를 시작하겠습니다.',
    },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}
