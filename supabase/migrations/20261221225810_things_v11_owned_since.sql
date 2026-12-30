alter table public.items
  add column if not exists owned_on date,
  add column if not exists owned_marked_at timestamptz;
grant select (owned_on, owned_marked_at) on public.items to authenticated;
grant update (have, gone_reason, owned_on) on public.items to authenticated;

create or replace function public.items_owned_mark() returns trigger
language plpgsql set search_path to '' as $f$
begin
  if tg_op = 'INSERT' then
    if new.have then new.owned_marked_at := coalesce(new.owned_marked_at, now()); end if;
  elsif new.have and not old.have then
    new.owned_marked_at := now();
  end if;
  return new;
end $f$;
drop trigger if exists items_owned_mark on public.items;
create trigger items_owned_mark before insert or update of have on public.items
  for each row execute function public.items_owned_mark();

update public.items set owned_marked_at = created_at where have and owned_marked_at is null;
