import test from 'node:test';
import assert from 'node:assert/strict';
import { buildWritingPrompt, validateAiDraft, aiDraftFromPhotos, writeDraft } from '../lib/kakaoworkAiWrite.mjs';

const NOTE = '청라롯데캐슬 아파트 떨어지는 기성시트 인테리어필름으로 보수 영림px449 발렌블랑';

test('prompt strips complex/defect and carries structure rules', () => {
  const p = buildWritingPrompt(NOTE, 10);
  assert.ok(!p.includes('롯데캐슬'));
  assert.ok(!p.includes('떨어지는'));
  assert.ok(p.includes('청라'));
  assert.ok(p.includes('PX449'));
  assert.ok(p.includes('시공 전'));
  assert.ok(p.includes('사진 견적 안내'));
  assert.ok(p.includes('카카오톡 intefilm'));
});

test('prompt carries originality, keyword and Naver rules', () => {
  const p = buildWritingPrompt(NOTE, 10);
  assert.ok(p.includes('원본성'));
  assert.ok(p.includes('베끼지 마라'));
  assert.ok(p.includes('핵심 키워드'));
  assert.ok(p.includes('키워드 스터핑 금지'));
  assert.ok(p.includes('네이버 블로그 규정'));
  assert.ok(p.includes('허위 후기 금지'));
  assert.ok(p.includes('마지막 사진 견적 안내에만'));
});

test('validate repairs soft issues instead of discarding the draft', () => {
  const good = { blogTitle: '청라 싱크대 인테리어필름 시공 후기', blogBody: '본문 '.repeat(120), instagramCaption: '캡션 '.repeat(20) };
  assert.equal(validateAiDraft({ ...good, blogBody: '인테리어필름 '.repeat(20) + good.blogBody }), null);
  const contact = validateAiDraft({ ...good, blogBody: good.blogBody + ' 카카오톡 intefilm intefilm' });
  assert.equal(contact.blogBody.split('intefilm').length - 1, 1);
  const tagged = validateAiDraft({ ...good, blogBody: good.blogBody + ' #청라인테리어필름' });
  assert.ok(!tagged.blogBody.includes('#'));
  const caption = validateAiDraft({ ...good, instagramCaption: good.instagramCaption + ' #a'.repeat(11) });
  assert.equal(caption.instagramCaption.split('#').length - 1, 10);
  const soft = validateAiDraft({ ...good, blogBody: good.blogBody + ' 들뜸 없이 마감했고 벗겨진 부분도 정리했습니다' });
  assert.ok(soft && !soft.blogBody.includes('들뜸') && !soft.blogBody.includes('벗겨진'));
  assert.equal(validateAiDraft({ ...good, blogTitle: '청라 싱크대 인테리어필름 최저가 시공' }), null);
});

test('validate rejects price/complex claims and short output', () => {
  const good = { blogTitle: '청라 싱크대 인테리어필름 시공 후기', blogBody: '본문 '.repeat(120), instagramCaption: '캡션 '.repeat(20) };
  assert.ok(validateAiDraft(good));
  assert.equal(validateAiDraft({ ...good, blogBody: good.blogBody + ' 비용은 30만원입니다' }), null);
  assert.equal(validateAiDraft({ ...good, blogTitle: '롯데캐슬 시공 후기 제목입니다' }), null);
  assert.equal(validateAiDraft({ blogTitle: '짧음', blogBody: '짧음', instagramCaption: '짧음' }), null);
});

test('no API key falls back to template', async () => {
  delete process.env.OPENAI_API_KEY;
  assert.equal(await aiDraftFromPhotos(NOTE, []), null);
  const draft = await writeDraft(NOTE, [{ buffer: Buffer.from('x'), type: 'image/jpeg' }]);
  assert.ok(draft.blogTitle.includes('청라'));
  assert.ok(!draft.aiWritten);
});

test('AI success path sends images and returns parsed draft', async () => {
  process.env.OPENAI_API_KEY = 'test-key';
  let sent;
  const fetchImpl = async (url, opts) => {
    sent = JSON.parse(opts.body);
    return {
      ok: true,
      json: async () => ({
        output_text: JSON.stringify({
          blogTitle: '청라 기성시트 인테리어필름 시공 후기, 영림 PX449 발렌블랑',
          blogBody: '안녕하세요, 기분좋은공간입니다. '.repeat(30),
          instagramCaption: '청라 인테리어필름 시공 완료했어요. '.repeat(5),
        }),
      }),
    };
  };
  const draft = await writeDraft(NOTE, [{ buffer: Buffer.from('img'), type: 'image/jpeg' }], fetchImpl);
  assert.equal(draft.aiWritten, true);
  assert.ok(draft.blogTitle.includes('PX449'));
  const content = sent.input[0].content;
  assert.ok(content.some((c) => c.type === 'input_image' && c.image_url.startsWith('data:image/jpeg;base64,')));
  delete process.env.OPENAI_API_KEY;
});

test('AI failure falls back to template', async () => {
  process.env.OPENAI_API_KEY = 'test-key';
  const draft = await writeDraft(NOTE, [], async () => ({ ok: false, json: async () => ({}) }));
  assert.ok(draft.blogBody.length > 100);
  assert.ok(!draft.aiWritten);
  delete process.env.OPENAI_API_KEY;
});

test('AI cover photo number is validated, fallback is last photo', () => {
  const good = { blogTitle: '청라 싱크대 인테리어필름 시공 후기', blogBody: '본문 '.repeat(120), instagramCaption: '캡션 '.repeat(20) };
  assert.equal(validateAiDraft({ ...good, coverPhotoNumber: 3 }, 5).coverPhotoIndex, 2);
  assert.equal(validateAiDraft({ ...good, coverPhotoNumber: 9 }, 5).coverPhotoIndex, 4);
  assert.equal(validateAiDraft(good, 5).coverPhotoIndex, 4);
  assert.equal(validateAiDraft(good, 0).coverPhotoIndex, null);
  assert.ok(buildWritingPrompt(NOTE, 5).includes('대표사진'));
});

test('prompt asks for first-hand field experience writing', () => {
  const p = buildWritingPrompt(NOTE, 5);
  for (const phrase of ['현장 경험', '도착', '탈거', '퍼티', '재단', '검수', '사진별 설명', '주의점', '고객 반응', '메모에 있을 때만', '말하듯', '반복하지 마라']) {
    assert.ok(p.includes(phrase), phrase);
  }
});

test('server AI context reserves quota instead of AI_QUOTA_UNAVAILABLE', async () => {
  const { createAiQuotaFetch, withServerAiContext } = await import('../lib/aiQuota.js');
  const calls = [];
  const db = {
    rpc: async (name, params) => {
      calls.push([name, params]);
      return { data: { ok: true }, error: null };
    },
  };
  const quotaFetch = createAiQuotaFetch({
    nativeFetch: async () => Response.json({ model: 'gpt-test', usage: {} }),
    getHeaders: async () => { throw new Error('headers must not be needed'); },
    makeDatabase: () => db,
  });
  const res = await withServerAiContext(
    { companyId: 'company-1', feature: 'help_chat' },
    () => quotaFetch('https://api.openai.com/v1/responses', { method: 'POST', body: '{}' }),
  );
  assert.equal(res.status, 200);
  assert.equal(calls[0][0], 'reserve_ai_with_badges');
  assert.equal(calls[0][1].p_company_id, 'company-1');
  assert.equal(calls[0][1].p_feature, 'help_chat');
});

test('server AI context is shared across duplicate module instances', async () => {
  // Next bundles instrumentation (quota fetch install) separately from
  // route handlers (withServerAiContext), so lib/aiQuota.js can exist as
  // two module instances. The context storage must be global, otherwise
  // the installed fetch sees no context and rejects with
  // AI_QUOTA_UNAVAILABLE (observed in production 2027-01-02 17:16 KST).
  const routeSide = await import('../lib/aiQuota.js');
  const instrumentationSide = await import('../lib/aiQuota.js?dup=1');
  const db = { rpc: async () => ({ data: { ok: true }, error: null }) };
  const quotaFetch = instrumentationSide.createAiQuotaFetch({
    nativeFetch: async () => Response.json({ model: 'gpt-test', usage: {} }),
    getHeaders: async () => { throw new Error('headers must not be needed'); },
    makeDatabase: () => db,
  });
  const res = await routeSide.withServerAiContext(
    { companyId: 'company-1', feature: 'help_chat' },
    () => quotaFetch('https://api.openai.com/v1/responses', { method: 'POST', body: '{}' }),
  );
  assert.equal(res.status, 200);
});
