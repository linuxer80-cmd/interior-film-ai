-- KakaoWork photo -> blog/Instagram draft queue.
-- Photos are downloaded immediately (download_url may expire) into a
-- private bucket; drafts wait for admin edit/approval. No auto-posting.
insert into storage.buckets (id, name, public)
values ('kakaowork-content', 'kakaowork-content', false)
on conflict (id) do nothing;

create table public.kakaowork_content_drafts (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  note text not null default '',
  photo_paths jsonb not null default '[]'::jsonb,
  photo_status text not null default 'pending',
  photo_error text,
  blog_title text not null default '',
  blog_body text not null default '',
  instagram_caption text not null default '',
  status text not null default 'draft',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index kakaowork_content_drafts_company_created
  on public.kakaowork_content_drafts(company_id, created_at desc);
alter table public.kakaowork_content_drafts enable row level security;
revoke all on public.kakaowork_content_drafts from public, anon, authenticated;
grant all on public.kakaowork_content_drafts to service_role;
