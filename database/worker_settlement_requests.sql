create extension if not exists btree_gist;

create table if not exists public.worker_settlement_requests (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  worker_user_id uuid not null references auth.users(id) on delete cascade,
  cycle text not null check (cycle in ('daily', 'weekly', 'monthly')),
  period_start date not null,
  period_end date not null check (period_end >= period_start),
  amount numeric not null check (amount > 0),
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  exclude using gist (
    company_id with =,
    worker_user_id with =,
    daterange(period_start, period_end, '[]') with &&
  ) where (reviewed_at is null)
);

create index if not exists worker_settlement_requests_company_idx
  on public.worker_settlement_requests(company_id, created_at desc);

alter table public.worker_settlement_requests enable row level security;
revoke all on public.worker_settlement_requests from public, anon, authenticated;
grant select, insert, update on public.worker_settlement_requests to service_role;
