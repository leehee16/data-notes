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
-- 지금 DB에 데이터가 있는 출처 네 곳을 미리 적어 둔다(주기는 비움).
insert into public.connectors (user_id, name, method, how_to, data_key) values
 ('5b797113-584b-42dd-9347-f527b4a45589', '네이버페이 내역 파일', 'manual', '', 'naverpay_file'),
 ('5b797113-584b-42dd-9347-f527b4a45589', '쿠팡 내역 파일', 'manual', '', 'coupang_file'),
 ('5b797113-584b-42dd-9347-f527b4a45589', '타오바오 내역 파일', 'manual', '', 'taobao_file'),
 ('5b797113-584b-42dd-9347-f527b4a45589', '네이버 메일', 'api', 'hojin-dw의 naver-mail-ingest가 IMAP으로 10분마다 자동으로 가져와요.', 'naver_mail');
