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
