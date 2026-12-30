-- hojin-apps 에 넣음. 타임라인 화면이 직접 넣은 기록을 적고, 붙인 것과 대략의 시각을 남기는 자리. 더하기만 하고 있던 줄은 그대로다
set local lock_timeout = '3s';

-- 1. 기록에 붙인 것
create table life.fact_link (
  fact_id bigint not null references life.fact (fact_id) on delete cascade,
  kind text not null constraint fact_link_kind_check check (kind in ('product', 'thing', 'tracker_entry')),
  ref_id text not null constraint fact_link_ref_id_not_blank_check check (btrim(ref_id) <> ''),
  tracker_entry_id uuid generated always as (case when kind = 'tracker_entry' then ref_id::uuid end) stored
    constraint fact_link_tracker_entry_id_key unique references tracker.entries (id) on delete cascade,
  primary key (fact_id, kind, ref_id)
);
comment on table life.fact_link is '기록(life.fact)에 붙인 것 하나가 한 줄. 기록을 지우면 같이 지워짐';
comment on column life.fact_link.fact_id is '어느 기록에 붙였는지';
comment on column life.fact_link.kind is '붙인 것의 종류. product 산 것, thing 내 물건, tracker_entry 기록 잔디의 줄';
comment on column life.fact_link.ref_id is '붙인 것의 번호. product 는 산 기록의 번호(주문-줄, 붙일 때의 gold.product 번호), thing 은 물건 번호(주문-줄#몇 번째), tracker_entry 는 tracker.entries 의 id. 프로덕트가 나중에 합쳐지거나 나뉘어도 산 기록의 번호는 그대로라 지금 든 프로덕트를 찾을 수 있음';
comment on column life.fact_link.tracker_entry_id is 'kind 가 tracker_entry 일 때 ref_id 에서 저절로 채워짐. 잔디 줄을 지우면 이 줄도 지워지고, 잔디 줄 하나는 기록 하나에만 붙음';
alter table life.fact_link enable row level security;
revoke all on life.fact_link from public, anon, authenticated, service_role;
grant select, insert, update, delete on life.fact_link to authenticated;
grant all on life.fact_link to service_role;
create policy fact_link_owner on life.fact_link for all to authenticated
  using ((select auth.uid()) = '5b797113-584b-42dd-9347-f527b4a45589'::uuid and ((select auth.jwt()) -> 'app_metadata' -> 'blog_admin') = 'true'::jsonb)
  with check ((select auth.uid()) = '5b797113-584b-42dd-9347-f527b4a45589'::uuid and ((select auth.jwt()) -> 'app_metadata' -> 'blog_admin') = 'true'::jsonb);

-- 2. 종류를 비울 수 있게
alter table life.fact alter column type drop not null;
do $$ begin
  execute format('comment on column life.fact.type is %L', col_description('life.fact'::regclass, 3) || '. 타임라인에서 골라 붙여 넣은 기록은 비움');
end $$;
comment on column life.fact.date_estimated is 'date 가 대략이면 참. 시각까지 적었으면 그 시각이 대략이라는 뜻(타임라인에서 끌어 놓은 시각)';

-- 3. 잔디 줄의 시각이 대략인지
alter table tracker.entries add column occurred_at_estimated boolean,
  add constraint tracker_entries_occurred_at_estimated_check check ((occurred_at is null) = (occurred_at_estimated is null));
comment on column tracker.entries.occurred_at is '한 시각. 모르면 비움. 기록(life.fact)에 붙은 줄의 시각은 life.fact.date 에만 적고 여기는 비움';
comment on column tracker.entries.occurred_at_estimated is 'occurred_at 이 대략이면 참(끌어 놓은 시각), 잰 시각이면 거짓. occurred_at 이 비면 같이 비움';
grant insert (occurred_at, occurred_at_estimated), update (occurred_at, occurred_at_estimated) on tracker.entries to authenticated;
