-- 커넥터 설정: 데이터 출처마다 방식, 가져오는 법, 마지막 데이터 날짜, 갱신 주기. 관제 화면 '커넥터' 탭이 읽고 쓴다.
-- data_key가 있으면 마지막 데이터 날짜는 hojin-dw에서 읽고, 없으면 last_data_on을 직접 적는다.
create table public.connectors (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null default auth.uid() references auth.users on delete cascade,
 name text not null check (char_length(btrim(name)) between 1 and 80),
 method text not null check (method in ('api','prompt','manual')),
 how_to text not null default '' check (char_length(how_to) <= 20000),
 data_key text check (data_key ~ '^[a-z][a-z_]{0,39}$'),
 last_data_on date,
 every_days integer check (every_days between 1 and 3650),
 created_at timestamptz not null default now()
);
create index connectors_user_idx on public.connectors(user_id);
alter table public.connectors enable row level security;
revoke all on public.connectors from public, anon, authenticated;
grant select, delete on public.connectors to authenticated;
grant insert(name, method, how_to, data_key, last_data_on, every_days),
      update(name, method, how_to, data_key, last_data_on, every_days) on public.connectors to authenticated;
create policy connectors_account on public.connectors for all to authenticated
 using (user_id=(select auth.uid()) and ((select auth.jwt())->'app_metadata'->'blog_admin')='true'::jsonb)
 with check (user_id=(select auth.uid()) and ((select auth.jwt())->'app_metadata'->'blog_admin')='true'::jsonb);
