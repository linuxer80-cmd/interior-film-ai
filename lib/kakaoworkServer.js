import { authenticateAdmin } from './siteCallAuth';
import { sealAppKey, openAppKey, newCallbackToken } from './kakaoworkCrypto.mjs';
import { canUseKakaowork } from './kakaoworkAccess.mjs';

export const kakaoworkJson = (body, status = 200) =>
  Response.json(body, { status, headers: { 'Cache-Control': 'private, no-store', Vary: 'Authorization' } });

// KakaoWork content-writing is still being finished, so only allow-listed
// companies (default: 기분좋은공간, slug "gibun") may see or use it. Other
// company owners are blocked here even if they open the URL directly.
// The company always comes from the signed-in profile, never from the request.
export async function companySlug(db, companyId) {
  const { data, error } = await db
    .from('companies')
    .select('slug')
    .eq('id', companyId)
    .maybeSingle();
  if (error) throw error;
  return data?.slug || null;
}

export async function kakaoworkAdmin(request) {
  const auth = await authenticateAdmin(request);
  if (auth.error) {
    throw Object.assign(Error(auth.error), { status: auth.status, publicMessage: auth.error });
  }
  const slug = await companySlug(auth.db, auth.companyId);
  if (!canUseKakaowork(slug)) {
    throw Object.assign(Error('아직 사용할 수 없는 기능입니다.'), {
      status: 403,
      publicMessage: '아직 사용할 수 없는 기능입니다.',
      kakaoworkNotAllowed: true,
    });
  }
  return { ...auth, companySlug: slug };
}

export async function connectionRow(db, companyId) {
  const { data, error } = await db
    .from('kakaowork_connections')
    .select('*')
    .eq('company_id', companyId)
    .maybeSingle();
  if (error) throw error;
  return data;
}

export function publicConnection(row, origin) {
  if (!row) return { connected: false };
  return {
    connected: true,
    botId: row.bot_id,
    botName: row.bot_name,
    appKeyMasked: '••••••••',
    callbackUrl: `${origin}/api/kakaowork/callback/${row.callback_token}`,
    connectedAt: row.created_at,
    updatedAt: row.updated_at,
    lastEventAt: row.last_event_at,
  };
}

// Validate the key against KakaoWork before saving, like the online-sales
// connect flow. The key itself is never returned or logged.
export async function fetchBotInfo(appKey, fetchImpl = fetch) {
  const response = await fetchImpl('https://api.kakaowork.com/v1/bots.info', {
    headers: { Authorization: `Bearer ${appKey}` },
  });
  const body = await response.json().catch(() => null);
  if (!body?.success || !body.info?.bot_id) {
    throw Object.assign(Error('카카오워크 봇 정보를 확인하지 못했습니다. App Key를 확인해주세요.'), {
      status: 400,
      publicMessage: '카카오워크 봇 정보를 확인하지 못했습니다. App Key를 확인해주세요.',
    });
  }
  return { botId: String(body.info.bot_id), botName: body.info.title || null, status: body.info.status || null };
}

export async function connectKakaowork(db, companyId, appKey) {
  const bot = await fetchBotInfo(appKey);
  const existing = await connectionRow(db, companyId);
  const row = {
    company_id: companyId,
    bot_id: bot.botId,
    bot_name: bot.botName,
    app_key_ciphertext: sealAppKey(appKey, companyId, bot.botId),
    // Keep the callback URL stable across key rotation for the same company.
    callback_token: existing?.callback_token || newCallbackToken(),
    updated_at: new Date().toISOString(),
  };
  const { error } = await db.from('kakaowork_connections').upsert(row, { onConflict: 'company_id' });
  if (error) throw error;
  return connectionRow(db, companyId);
}

export function decryptAppKey(row) {
  return openAppKey(row.app_key_ciphertext, row.company_id, row.bot_id);
}

export function kakaoworkError(e) {
  return kakaoworkJson(
    { error: e.publicMessage || '카카오워크 설정을 처리하지 못했습니다. 잠시 후 다시 시도해주세요.' },
    e.status || 500,
  );
}
