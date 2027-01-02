-- KakaoWork per-company bot connections and callback events.
-- Each company admin registers their own KakaoWork bot App Key in
-- /admin/kakaowork. The key is AES-256-GCM encrypted server-side and never
-- returned to the browser. The callback URL carries a per-company token so
-- incoming callbacks can be attributed and verified with that company's key.
create table public.kakaowork_connections (
  company_id uuid primary key references public.companies(id) on delete cascade,
  bot_id text not null,
  bot_name text,
  app_key_ciphertext text not null,
  callback_token text not null unique,
  last_event_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.kakaowork_connections enable row level security;
revoke all on public.kakaowork_connections from public, anon, authenticated;
grant all on public.kakaowork_connections to service_role;

create table public.kakaowork_callback_events (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  event_type text not null default 'unknown',
  react_user_id text,
  conversation_id text,
  message_id text,
  action_name text,
  auth_status text not null default 'no_token',
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index kakaowork_callback_events_company_created
  on public.kakaowork_callback_events(company_id, created_at desc);
alter table public.kakaowork_callback_events enable row level security;
revoke all on public.kakaowork_callback_events from public, anon, authenticated;
grant all on public.kakaowork_callback_events to service_role;
