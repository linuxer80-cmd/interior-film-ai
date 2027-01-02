import assert from 'node:assert/strict';
import { generateKeyPairSync, createSign } from 'node:crypto';
import test from 'node:test';
import {
  checkCallbackAuth,
  redactPayload,
  summarizeCallback,
  verifyRs256Jwt,
} from '../lib/kakaoworkCallback.mjs';

test('redactPayload hides tokens and contact fields', () => {
  const out = redactPayload({
    type: 'submit_action',
    access_token: 'abc',
    user: { email: 'a@example.com', name: '정근호' },
    message: { text: 'hello' },
  });
  assert.equal(out.access_token, '[redacted]');
  assert.equal(out.user.email, '[redacted]');
  assert.equal(out.user.name, '정근호');
  assert.equal(out.message.text, 'hello');
});

test('summarizeCallback extracts routing fields', () => {
  const summary = summarizeCallback({
    type: 'submit_action',
    react_user_id: 123,
    action_name: 'content',
    message: { id: 9, conversation_id: 55 },
  });
  assert.deepEqual(summary, {
    eventType: 'submit_action',
    reactUserId: '123',
    conversationId: '55',
    messageId: '9',
    actionName: 'content',
  });
  assert.equal(summarizeCallback(null).eventType, 'unknown');
});

function makeToken() {
  const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const jwk = publicKey.export({ format: 'jwk' });
  jwk.kid = 'test-kid';
  jwk.kty = 'RSA';
  const encode = (obj) => Buffer.from(JSON.stringify(obj)).toString('base64url');
  const signingInput = `${encode({ alg: 'RS256', kid: 'test-kid' })}.${encode({ exp: 4102444800 })}`;
  const signature = createSign('RSA-SHA256').update(signingInput).sign(privateKey).toString('base64url');
  return { token: `${signingInput}.${signature}`, keys: [jwk] };
}

test('verifyRs256Jwt accepts a valid signature and rejects tampering', () => {
  const { token, keys } = makeToken();
  assert.equal(verifyRs256Jwt(token, keys), true);
  assert.equal(verifyRs256Jwt(`${token}x`, keys), false);
  assert.equal(verifyRs256Jwt(token, []), false);
  assert.equal(verifyRs256Jwt('not-a-jwt', keys), false);
});

test('checkCallbackAuth without app key records but does not reject', async () => {
  assert.equal(await checkCallbackAuth(null, null), 'no_token');
  assert.equal(await checkCallbackAuth('Bearer abc.def.ghi', null), 'unverified_no_app_key');
});

test('checkCallbackAuth verifies against fetched JWKS', async () => {
  const { token, keys } = makeToken();
  const fetchImpl = async () => ({ json: async () => ({ success: true, keys }) });
  assert.equal(await checkCallbackAuth(`Bearer ${token}`, 'app-key', fetchImpl), 'verified');
  assert.equal(await checkCallbackAuth('Bearer aaa.bbb.ccc', 'app-key', fetchImpl), 'invalid');
});

import { sealAppKey, openAppKey, newCallbackToken } from '../lib/kakaoworkCrypto.mjs';

test('app key encryption is bound to company and bot', () => {
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-root-key-0123456789-0123456789';
  const sealed = sealAppKey('secret-app-key', 'company-a', '9205');
  assert.equal(openAppKey(sealed, 'company-a', '9205'), 'secret-app-key');
  assert.throws(() => openAppKey(sealed, 'company-b', '9205'));
  assert.throws(() => openAppKey(sealed, 'company-a', '9999'));
  assert.ok(!sealed.includes('secret-app-key'));
});

test('callback tokens are random and url-safe', () => {
  const a = newCallbackToken();
  const b = newCallbackToken();
  assert.notEqual(a, b);
  assert.match(a, /^[A-Za-z0-9_-]+$/);
});

import { canUseKakaowork, allowedKakaoworkSlugs } from '../lib/kakaoworkAccess.mjs';

test('kakaowork is limited to gibun by default', () => {
  assert.equal(canUseKakaowork('gibun', {}), true);
  assert.equal(canUseKakaowork('other-company', {}), false);
  assert.equal(canUseKakaowork(null, {}), false);
  assert.equal(canUseKakaowork('', {}), false);
});

test('kakaowork allow-list can be widened by env', () => {
  const env = { KAKAOWORK_ALLOWED_COMPANY_SLUGS: 'gibun, second' };
  assert.equal(canUseKakaowork('second', env), true);
  assert.equal(canUseKakaowork('third', env), false);
  assert.deepEqual([...allowedKakaoworkSlugs({})], ['gibun']);
});
