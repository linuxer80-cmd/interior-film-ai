-- KakaoWork bot callback events (필름장이 콘텐츠봇).
-- Stores the redacted callback payload so we can verify what a
-- conversational-bot call carries (for example photo attachments)
-- before building content automation on top of it.
create table public.kakaowork_callback_events (
  id uuid primary key default gen_random_uuid(),
  event_type text not null default 'unknown',
  react_user_id text,
  conversation_id text,
  message_id text,
  action_name text,
  auth_status text not null default 'no_token',
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index kakaowork_callback_events_created
  on public.kakaowork_callback_events(created_at desc);
alter table public.kakaowork_callback_events enable row level security;
revoke all on public.kakaowork_callback_events from public, anon, authenticated;
grant all on public.kakaowork_callback_events to service_role;
