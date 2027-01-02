import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'node:crypto';

// Per-company KakaoWork App Key encryption. Same pattern as online sales:
// AES-256-GCM, HKDF-derived key from a server-only root, AAD binds the
// ciphertext to one company and bot so it cannot be replayed for another.
function encryptionKey() {
  const root = process.env.MARKETING_TOKEN_ENCRYPTION_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!root || root.length < 32) throw Error('암호화 서버 설정 누락');
  return Buffer.from(hkdfSync('sha256', root, 'filmjang-kakaowork-v1', 'kakaowork-app-key', 32));
}
const context = (companyId, botId) => Buffer.from(`${companyId}:kakaowork:${botId}`);

export function sealAppKey(value, companyId, botId) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', encryptionKey(), iv);
  cipher.setAAD(context(companyId, botId));
  const body = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
  return ['v1', iv.toString('base64url'), cipher.getAuthTag().toString('base64url'), body.toString('base64url')].join('.');
}

export function openAppKey(value, companyId, botId) {
  const [version, iv, tag, body] = String(value || '').split('.');
  if (version !== 'v1') throw Error('암호화 버전 오류');
  const decipher = createDecipheriv('aes-256-gcm', encryptionKey(), Buffer.from(iv, 'base64url'));
  decipher.setAAD(context(companyId, botId));
  decipher.setAuthTag(Buffer.from(tag, 'base64url'));
  return Buffer.concat([decipher.update(Buffer.from(body, 'base64url')), decipher.final()]).toString('utf8');
}

export function newCallbackToken() {
  return randomBytes(24).toString('base64url');
}
