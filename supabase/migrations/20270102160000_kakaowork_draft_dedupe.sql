-- Dedupe redelivered KakaoWork photo callbacks and link memo messages
-- sent separately from the photos (same conversation/user).
alter table public.kakaowork_content_drafts
  add column if not exists dedupe_key text,
  add column if not exists conversation_id text,
  add column if not exists react_user_id text;
create unique index if not exists kakaowork_content_drafts_dedupe
  on public.kakaowork_content_drafts(company_id, dedupe_key)
  where dedupe_key is not null;
