-- Representative (cover) photo per content draft: index into photo_paths.
-- Null means "not chosen yet" and the app falls back to the last photo.
alter table public.kakaowork_content_drafts
  add column if not exists cover_photo_index integer
  check (cover_photo_index is null or cover_photo_index >= 0);
