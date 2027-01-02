import { createClient } from '@supabase/supabase-js';
import { checkCallbackAuth, redactPayload, summarizeCallback } from '../../../../lib/kakaoworkCallback.mjs';

export const runtime = 'nodejs';

// KakaoWork bot callback receiver (필름장이 콘텐츠봇).
// First step: record the redacted payload so we can confirm what a
// conversational-bot call actually carries (especially photo attachments),
// then acknowledge with HTTP 200 as the KakaoWork docs require.
export async function GET() {
  return Response.json(
    { success: true, service: 'kakaowork-callback' },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}

export async function POST(request) {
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

  const authStatus = await checkCallbackAuth(
    request.headers.get('authorization'),
    process.env.KAKAOWORK_APP_KEY,
  );
  if (authStatus === 'invalid') {
    return Response.json({ success: false, error: 'invalid signature' }, { status: 401 });
  }

  const summary = summarizeCallback(payload);
  let stored = false;
  if (process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY) {
    try {
      const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
      const { error } = await db.from('kakaowork_callback_events').insert({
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
    } catch (error) {
      // Never log the payload itself. A missing table (migration not applied
      // yet) must not fail KakaoWork verification, so we still acknowledge.
      console.error('kakaowork callback store failed', error?.code || error?.message || 'unknown');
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
      text: '받았습니다. 현장 사진과 정보를 확인해 블로그·인스타그램 글 준비를 시작하겠습니다.',
    },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}
