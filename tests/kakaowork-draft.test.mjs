import test from 'node:test';
import assert from 'node:assert/strict';
import { extractAttachments, safePhotoName, draftFromNote } from '../lib/kakaoworkDraft.mjs';
import { canUseKakaowork } from '../lib/kakaoworkAccess.mjs';

test('extracts https photo attachments only', () => {
  const got = extractAttachments({ attachments: [
    { file_name: 'a.jpg', file_size: 10, download_url: 'https://x/a', attachment_id: 1 },
    { file_name: 'b.jpg', download_url: 'http://x/b' },
  ] });
  assert.equal(got.length, 1);
  assert.equal(got[0].fileName, 'a.jpg');
});

test('safe photo names', () => {
  assert.equal(safePhotoName('../../evil.JPEG', 0), 'photo-1.jpg');
  assert.equal(safePhotoName('x.png', 2), 'photo-3.png');
});

test('draft uses memo, closes with photo inquiry, no price/AS claims', () => {
  const d = draftFromNote('청라 싱크대 상하부장 영림 PS170', 2);
  assert.match(d.blogTitle, /싱크대/);
  assert.match(d.instagramCaption, /사진 보내주세요/);
  assert.doesNotMatch(d.blogBody + d.instagramCaption, /만원|AS|무상|보증/);
});

test('other companies remain blocked', () => {
  assert.equal(canUseKakaowork('gibun', {}), true);
  assert.equal(canUseKakaowork('other-company', {}), false);
  assert.equal(canUseKakaowork(null, {}), false);
});

import { dedupeKeyFor, payloadMeta, sanitizeMemo } from '../lib/kakaoworkDraft.mjs';

test('dedupe key is stable regardless of attachment order', () => {
  const a = [{ attachmentId: '2', fileName: 'b.jpg' }, { attachmentId: '1', fileName: 'a.jpg' }];
  const b = [...a].reverse();
  assert.equal(dedupeKeyFor(a), dedupeKeyFor(b));
  assert.notEqual(dedupeKeyFor(a), dedupeKeyFor([{ attachmentId: '3', fileName: 'c.jpg' }]));
});

test('empty memo makes no invented title', () => {
  const d = draftFromNote('', 3);
  assert.equal(d.needsNote, true);
  assert.equal(d.blogTitle, '');
});

test('complex name and defect wording are stripped from copy', () => {
  const memo = '청라롯데캐슬 아파트 떨어지는 기성시트 인테리어필름으로 보수 영림px449 발렌블랑';
  assert.doesNotMatch(sanitizeMemo(memo), /롯데캐슬|떨어지는|아파트/);
  const d = draftFromNote(memo, 2);
  assert.doesNotMatch(d.blogTitle + d.blogBody + d.instagramCaption, /롯데캐슬|떨어지는/);
  assert.match(d.blogBody, /영림 ?PX449/i);
});

test('payload meta reads top-level conversation, user, text', () => {
  const m = payloadMeta({ conversation_id: 11, user_id: 22, text: ' 청라 싱크대 ' });
  assert.deepEqual(m, { conversationId: '11', userId: '22', text: '청라 싱크대' });
});

test('draft parses region, part, film and builds structured body', () => {
  const d = draftFromNote('송도 갈색 싱크대 상하부장 영림 PS035 포그그레이', 6);
  assert.match(d.blogTitle, /송도 싱크대/);
  assert.match(d.blogTitle, /영림 PS035/);
  for (const section of ['시공 전 고민', '작업 과정', '완성 후 변화', '사진 견적 안내', '카카오톡 intefilm']) {
    assert.match(d.blogBody, new RegExp(section));
  }
  assert.match(d.blogBody, /필름이 겹쳐지는 부분/);
  assert.doesNotMatch(d.blogBody, /만원|AS|에이에스/);
  assert.match(d.instagramCaption, /#송도인테리어필름/);
  assert.match(d.instagramCaption, /사진 보내주세요/);
});

test('cover photo defaults to last photo and orders cover first', async () => {
  const { coverIndexFor, orderedPhotoIndexes } = await import('../lib/kakaoworkDraft.mjs');
  assert.equal(coverIndexFor(0, null), null);
  assert.equal(coverIndexFor(5, null), 4);
  assert.equal(coverIndexFor(5, 2), 2);
  assert.equal(coverIndexFor(5, 9), 4);
  assert.deepEqual(orderedPhotoIndexes(4, 2), [2, 0, 1, 3]);
  assert.deepEqual(orderedPhotoIndexes(0, null), []);
});
