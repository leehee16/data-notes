-- 후보 카드 버튼 셋(소유 / 소유 안 함 / 물건 아님, 호진 2026-12-21). item_accept에 p_have(기본 true)를 더해
-- "소유 안 함"은 have=false 물건으로 넣는다. 나머지 동작은 그대로.
do $mig$
declare d text; n int;
begin
  d := pg_get_functiondef('public.item_accept(uuid[],uuid,text,text,boolean)'::regprocedure);
  d := replace(d, 'p_split boolean DEFAULT false)', 'p_split boolean DEFAULT false, p_have boolean DEFAULT true)');
  d := replace(d, 'total_qty, true, (select min(ordered_at)', 'total_qty, coalesce(p_have, true), (select min(ordered_at)');
  d := replace(d, '1, true, line.ordered_at', '1, coalesce(p_have, true), line.ordered_at');
  n := (length(d) - length(replace(d, 'coalesce(p_have, true)', ''))) / length('coalesce(p_have, true)');
  if n <> 2 or position('p_have boolean DEFAULT true' in d) = 0 then raise exception 'pattern mismatch %', n; end if;
  drop function public.item_accept(uuid[],uuid,text,text,boolean);
  execute d;
  revoke all on function public.item_accept(uuid[],uuid,text,text,boolean,boolean) from public, anon;
  grant execute on function public.item_accept(uuid[],uuid,text,text,boolean,boolean) to authenticated;
end
$mig$;
