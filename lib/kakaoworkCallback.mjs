import { createHash, createPublicKey, createVerify } from 'node:crypto';

// KakaoWork bot callback helpers.
// Docs: https://docs.kakaowork.com/kakao_work/webapireference/reactive/
//       https://docs.kakaowork.com/kakao_work/webapireference/auth/
// KakaoWork POSTs JSON to the registered Callback URL. When present, the
// Authorization header carries a Bearer JWT signed with RS256, verifiable
// with the public keys from GET https://api.kakaowork.com/v1/auth.jwks
// (that call itself needs the bot App Key).

const SENSITIVE_KEY = /(token|secret|password|authorization|app_?key|api_?key|phone|email)/i;

export function redactPayload(value, depth = 0) {
  if (depth > 8) return '[truncated]';
  if (Array.isArray(value)) return value.slice(0, 50).map((v) => redactPayload(v, depth + 1));
  if (value && typeof value === 'object') {
    const out = {};
    for (const [key, v] of Object.entries(value)) {
      out[key] = SENSITIVE_KEY.test(key) ? '[redacted]' : redactPayload(v, depth + 1);
    }
    return out;
  }
  if (typeof value === 'string' && value.length > 4000) return `${value.slice(0, 4000)}…[truncated]`;
  return value;
}

export function summarizeCallback(payload) {
  const p = payload && typeof payload === 'object' ? payload : {};
  const message = p.message && typeof p.message === 'object' ? p.message : {};
  return {
    eventType: typeof p.type === 'string' ? p.type : 'unknown',
    reactUserId: p.react_user_id != null ? String(p.react_user_id) : null,
    conversationId: message.conversation_id != null ? String(message.conversation_id) : null,
    messageId: message.id != null ? String(message.id) : null,
    actionName: typeof p.action_name === 'string' ? p.action_name : null,
  };
}

function base64UrlDecode(segment) {
  return Buffer.from(segment.replace(/-/g, '+').replace(/_/g, '/'), 'base64');
}

export function decodeJwt(token) {
  const parts = String(token || '').split('.');
  if (parts.length !== 3) return null;
  try {
    return {
      header: JSON.parse(base64UrlDecode(parts[0]).toString('utf8')),
      claims: JSON.parse(base64UrlDecode(parts[1]).toString('utf8')),
      signingInput: `${parts[0]}.${parts[1]}`,
      signature: base64UrlDecode(parts[2]),
    };
  } catch {
    return null;
  }
}

// Verify an RS256 JWT against a JWKS key list. Returns true only when the
// signature checks out and exp (when present) has not passed.
export function verifyRs256Jwt(token, keys, nowSeconds = Math.floor(Date.now() / 1000)) {
  const decoded = decodeJwt(token);
  if (!decoded || decoded.header.alg !== 'RS256') return false;
  if (decoded.claims.exp != null && Number(decoded.claims.exp) < nowSeconds) return false;
  const jwk = (keys || []).find((k) => k.kid === decoded.header.kid && k.kty === 'RSA');
  if (!jwk) return false;
  try {
    const publicKey = createPublicKey({ key: jwk, format: 'jwk' });
    return createVerify('RSA-SHA256').update(decoded.signingInput).verify(publicKey, decoded.signature);
  } catch {
    return false;
  }
}

// Cache per App Key (hashed) so one company's keys never verify another's.
const jwksCache = new Map();

export async function fetchJwks(appKey, fetchImpl = fetch) {
  const now = Date.now();
  const cacheKey = createHash('sha256').update(appKey).digest('hex');
  const cached = jwksCache.get(cacheKey);
  if (cached && now - cached.fetchedAt < 10 * 60 * 1000) return cached.keys;
  const response = await fetchImpl('https://api.kakaowork.com/v1/auth.jwks', {
    headers: { Authorization: `Bearer ${appKey}` },
  });
  const body = await response.json().catch(() => null);
  if (!body?.success || !Array.isArray(body.keys)) throw new Error('auth.jwks 조회 실패');
  jwksCache.set(cacheKey, { keys: body.keys, fetchedAt: now });
  return body.keys;
}

// Returns one of: 'verified', 'invalid', 'no_token', 'unverified_no_app_key'.
// The appKey is the company's own registered bot key. Without it we cannot
// fetch the JWKS, so the callback is recorded but not rejected.
export async function checkCallbackAuth(authorizationHeader, appKey, fetchImpl = fetch) {
  const match = /^Bearer\s+(.+)$/i.exec(authorizationHeader || '');
  if (!match) return 'no_token';
  if (!appKey) return 'unverified_no_app_key';
  try {
    const keys = await fetchJwks(appKey, fetchImpl);
    return verifyRs256Jwt(match[1], keys) ? 'verified' : 'invalid';
  } catch {
    return 'invalid';
  }
}
