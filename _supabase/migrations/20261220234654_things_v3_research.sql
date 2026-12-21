-- 물건 대장 v3: 제품 조사 기록 (hojin-apps)
-- 작업공간에서 "조사"를 누르면 requested 줄이 생기고, Claude가 조사해서 done으로 채움(새 키 없이 DB 도구로).
create table public.item_research (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null default auth.uid() references auth.users on delete cascade,
 product_id uuid not null references public.item_products on delete cascade,
 item_id uuid references public.items on delete set null,
 status text not null default 'requested' check (status in ('requested','done','failed')),
 question text check (question is null or length(question) <= 300),
 summary text check (summary is null or length(summary) <= 1000),
 facts jsonb not null default '{}'::jsonb check (jsonb_typeof(facts) = 'object'),
 sources jsonb not null default '[]'::jsonb check (jsonb_typeof(sources) = 'array'),
 note text check (note is null or length(note) <= 500),
 requested_at timestamptz not null default now(),
 researched_at timestamptz
);
comment on table public.item_research is '제품 조사 기록. facts: spec[{label,value}], care, consumables[{name,every_days,note}], warranty_months, price{amount,currency,where,checked_at}, manual_url, official_url, recall. sources: [{title,url,checked_at}].
layer=app; kind=curated; writer=작업공간(요청)+Claude(조사); pii=low; status=active';
create unique index item_research_one_open on public.item_research(product_id) where status = 'requested';
create index item_research_product on public.item_research(product_id, requested_at desc);

alter table public.item_research enable row level security;
create policy item_research_self on public.item_research for all to authenticated
  using (user_id = (select auth.uid()) and ((select auth.jwt())->'app_metadata'->'blog_admin') = 'true')
  with check (user_id = (select auth.uid()) and ((select auth.jwt())->'app_metadata'->'blog_admin') = 'true');
revoke all on public.item_research from public, anon, authenticated;
grant select on public.item_research to authenticated;
grant insert (product_id, item_id, question) on public.item_research to authenticated;
