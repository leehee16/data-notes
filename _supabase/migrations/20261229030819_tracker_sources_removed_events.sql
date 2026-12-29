alter table tracker.categories add constraint tracker_categories_user_id_id_key unique (user_id, id);

create table tracker.sources (
  source_id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  category_id uuid not null,
  event_kind text not null check (event_kind in ('payment')),
  event_name text not null check (char_length(btrim(event_name)) between 1 and 255),
  starts_on date,
  state text not null default 'on' check (state in ('on', 'off', 'closed')),
  created_at timestamptz not null default now(),
  unique (category_id, event_kind, event_name),
  unique (user_id, category_id, source_id),
  foreign key (user_id, category_id) references tracker.categories (user_id, id) on delete cascade
);
comment on table tracker.sources is '주제(categories)에 붙인 데이터 트래커 하나가 한 줄. 직접 입력은 모든 주제에 있어 줄로 안 적음';
comment on column tracker.sources.source_id is '트래커 id. entries.source_id 가 가리킴';
comment on column tracker.sources.user_id is '주인';
comment on column tracker.sources.category_id is '붙은 주제';
comment on column tracker.sources.event_kind is '데이터 종류. payment = 결제';
comment on column tracker.sources.event_name is '데이터 이름. 결제면 가게 이름 (hojin-dw gold.event.event_name)';
comment on column tracker.sources.starts_on is '이 날짜부터 채움. 비면 지난 데이터까지';
comment on column tracker.sources.state is 'on 켬, off 끔, closed 닫은 제안';
comment on column tracker.sources.created_at is '붙인 때';

create table tracker.removed_events (
  user_id uuid not null,
  category_id uuid not null,
  source_event_id text not null,
  removed_at timestamptz not null default now(),
  primary key (category_id, source_event_id)
);
comment on table tracker.removed_events is '지운 기록 줄 중 데이터와 이어졌던 것. 트래커가 다시 넣지 않게 함. entries 를 지우면 저절로 적힘';
comment on column tracker.removed_events.user_id is '주인';
comment on column tracker.removed_events.category_id is '주제';
comment on column tracker.removed_events.source_event_id is '지운 줄에 이어져 있던 이벤트 id';
comment on column tracker.removed_events.removed_at is '지운 때';

alter table tracker.sources enable row level security;
alter table tracker.removed_events enable row level security;
create policy tracker_source_account on tracker.sources for all to authenticated
  using (user_id = (select auth.uid()) and ((select auth.jwt()) -> 'app_metadata' -> 'blog_admin') = 'true'::jsonb)
  with check (user_id = (select auth.uid()) and ((select auth.jwt()) -> 'app_metadata' -> 'blog_admin') = 'true'::jsonb);
create policy workspace_reader on tracker.sources for select to authenticated
  using (user_id = (select public.readable_workspace('tracker')));
create policy tracker_removed_event_account on tracker.removed_events for all to authenticated
  using (user_id = (select auth.uid()) and ((select auth.jwt()) -> 'app_metadata' -> 'blog_admin') = 'true'::jsonb)
  with check (user_id = (select auth.uid()) and ((select auth.jwt()) -> 'app_metadata' -> 'blog_admin') = 'true'::jsonb);
create policy workspace_reader on tracker.removed_events for select to authenticated
  using (user_id = (select public.readable_workspace('tracker')));

revoke all on tracker.sources, tracker.removed_events from anon, authenticated;
grant select on tracker.sources, tracker.removed_events to authenticated;
grant insert (category_id, event_kind, event_name, starts_on, state) on tracker.sources to authenticated;
grant update (starts_on, state) on tracker.sources to authenticated;
grant all on tracker.sources, tracker.removed_events to service_role;

alter table tracker.entries drop constraint tracker_entries_provenance;
alter table tracker.entries add constraint tracker_entries_provenance check (
  (source_id is null or (source_event_id is not null and occurred_at is not null))
  and (source_event_id is null or (category_id is not null and char_length(btrim(source_event_id)) between 1 and 255)));
alter table tracker.entries add constraint tracker_entries_source_fk
  foreign key (user_id, category_id, source_id) references tracker.sources (user_id, category_id, source_id);
drop index tracker.tracker_entries_source_dedupe;
create unique index tracker_entries_source_dedupe on tracker.entries (category_id, source_event_id)
  where source_event_id is not null;
comment on column tracker.entries.source_id is '이 줄을 넣은 트래커 (tracker.sources). 직접 누른 줄은 비움';
comment on column tracker.entries.source_event_id is '이어진 이벤트 (hojin-dw gold.event.event_id). 직접 누른 줄에 이은 것도 여기';

create function tracker.record_removed_event() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into tracker.removed_events (user_id, category_id, source_event_id)
  values (old.user_id, old.category_id, old.source_event_id)
  on conflict (category_id, source_event_id) do nothing;
  return old;
end $$;
create trigger record_removed_event after delete on tracker.entries
  for each row when (old.source_event_id is not null) execute function tracker.record_removed_event();
