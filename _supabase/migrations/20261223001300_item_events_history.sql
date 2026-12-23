-- 물건 이력: 무엇이 바뀌었는지(kind/detail), 실제로 일어난 날(happened_on, 사람이 넣음), 기록한 때(recorded_at, 자동), 실제 날짜를 고친 때(updated_at).
create table public.item_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid(),
  item_id uuid not null references public.items(id) on delete cascade,
  kind text not null check (kind in ('created','have','gone','kind','edit','unpack')),
  detail jsonb not null default '{}'::jsonb,
  happened_on date,
  recorded_at timestamptz not null default now(),
  updated_at timestamptz
);
create index item_events_item_idx on public.item_events (item_id, recorded_at desc);
alter table public.item_events enable row level security;
create policy item_events_self on public.item_events for all
  using (user_id = (select auth.uid()) and ((select auth.jwt()) -> 'app_metadata' -> 'blog_admin') = 'true'::jsonb)
  with check (user_id = (select auth.uid()) and ((select auth.jwt()) -> 'app_metadata' -> 'blog_admin') = 'true'::jsonb);
revoke all on public.item_events from anon, authenticated;
grant select on public.item_events to authenticated;
grant insert (item_id, kind, detail, happened_on) on public.item_events to authenticated;
grant update (happened_on) on public.item_events to authenticated;

create or replace function public.item_events_touch() returns trigger language plpgsql set search_path to '' as $$
begin
  if new.happened_on is distinct from old.happened_on then new.updated_at := now(); end if;
  return new;
end $$;
create trigger item_events_touch before update on public.item_events for each row execute function public.item_events_touch();

-- 물건이 생기거나 소유 여부·종류·내용이 바뀌면 이력을 자동으로 남긴다(실제 날짜는 비워 둔다. 단 새 물건은 주문한 날).
create or replace function public.items_log_event() returns trigger language plpgsql security definer set search_path to '' as $$
declare fields text[] := '{}'; from_item text := nullif(current_setting('items.split_from', true), '');
begin
  if tg_op = 'INSERT' then
    insert into public.item_events(user_id, item_id, kind, detail, happened_on)
    values (new.user_id, new.id, 'created',
            jsonb_build_object('qty', new.qty) || case when from_item is not null then jsonb_build_object('from_item', from_item) else '{}'::jsonb end,
            case when from_item is null then (new.acquired_at at time zone 'Asia/Seoul')::date end);
    return new;
  end if;
  if new.have is distinct from old.have then
    insert into public.item_events(user_id, item_id, kind, detail) values (new.user_id, new.id, case when new.have then 'have' else 'gone' end, '{}'::jsonb);
  end if;
  if new.kind is distinct from old.kind then
    insert into public.item_events(user_id, item_id, kind, detail) values (new.user_id, new.id, 'kind', jsonb_build_object('from', old.kind, 'to', new.kind));
  end if;
  if new.name is distinct from old.name then fields := array_append(fields, 'name'); end if;
  if new.tags is distinct from old.tags then fields := array_append(fields, 'tags'); end if;
  if new.owned_on is distinct from old.owned_on then fields := array_append(fields, 'owned_on'); end if;
  if new.gone_reason is distinct from old.gone_reason then fields := array_append(fields, 'gone_reason'); end if;
  if new.note is distinct from old.note then fields := array_append(fields, 'note'); end if;
  if new.warranty_until is distinct from old.warranty_until then fields := array_append(fields, 'warranty_until'); end if;
  if new.reorder_every_days is distinct from old.reorder_every_days then fields := array_append(fields, 'reorder_every_days'); end if;
  if cardinality(fields) > 0 then
    insert into public.item_events(user_id, item_id, kind, detail) values (new.user_id, new.id, 'edit', jsonb_build_object('fields', to_jsonb(fields)));
  end if;
  return new;
end $$;
revoke all on function public.items_log_event() from public, anon, authenticated;
create trigger items_log_event after insert or update on public.items for each row execute function public.items_log_event();

-- item_split: 떼어 낸 새 물건의 '나옴' 이력에 어디서 나왔는지 남긴다(set_config items.split_from, 트랜잭션 안에서만).
CREATE OR REPLACE FUNCTION public.item_split(p_item_id uuid, p_count integer DEFAULT 1)
 RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
declare uid uuid := auth.uid(); i public.items; nid uuid; ratio numeric; moved numeric;
begin
 if not coalesce((auth.jwt()->'app_metadata'->'blog_admin')='true'::jsonb, false) then raise exception 'Not authorized'; end if;
 select * into i from public.items where id = p_item_id and user_id = uid for update;
 if i.id is null then raise exception 'Item not found'; end if;
 if p_count is null or p_count < 1 or i.qty <> trunc(i.qty) or p_count >= i.qty then raise exception 'Count must be 1 to qty-1 of a whole quantity'; end if;
 ratio := p_count / i.qty;
 moved := round(i.paid_amount * ratio, 2);
 perform set_config('items.split_from', i.id::text, true);
 insert into public.items(user_id, product_id, name, kind, qty, unit, have, gone_reason, acquired_at, paid_amount, currency, warranty_until, reorder_every_days, tags)
   values (uid, i.product_id, i.name, i.kind, p_count, i.unit, i.have, i.gone_reason, i.acquired_at, moved, i.currency, i.warranty_until, i.reorder_every_days, i.tags)
   returning id into nid;
 perform set_config('items.split_from', '', true);
 insert into public.item_source_links(item_id, source_id, user_id, share)
   select nid, source_id, uid, share * ratio from public.item_source_links where item_id = i.id;
 update public.item_source_links set share = share * (1 - ratio) where item_id = i.id;
 update public.items set qty = qty - p_count, paid_amount = paid_amount - moved where id = i.id;
 return nid;
end $function$;

-- 지금 있는 물건마다 '들어옴' 이력 하나: 기록한 때 = 물건을 만든 때, 실제 날짜 = 주문한 날(KST).
insert into public.item_events(user_id, item_id, kind, detail, happened_on, recorded_at)
select user_id, id, 'created', jsonb_build_object('qty', qty, 'backfill', true), (acquired_at at time zone 'Asia/Seoul')::date, created_at
from public.items;
