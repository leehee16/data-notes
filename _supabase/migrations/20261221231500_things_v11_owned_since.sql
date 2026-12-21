-- 물건 v11: 소유 시작 날짜. 호진 님 순서 "1. 소유한날(직접 입력) 2.버튼 누른날 3.택배 배송일 4.주문일"(배송일은 나중에).
-- owned_on = 직접 입력, owned_marked_at = 소유함으로 둔 때(받을 때 소유함, 또는 소유하지 않음 → 소유함). 화면은 owned_on → owned_marked_at → acquired_at(주문일) 순.
-- 같이 고침: 화면에서 소유 여부·없는 사유를 저장할 수 있게 have, gone_reason 고치기 권한.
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
