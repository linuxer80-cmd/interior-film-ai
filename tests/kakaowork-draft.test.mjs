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
