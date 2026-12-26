-- 작업공간 'DB 구조' 화면이 읽는 이 DB의 표 구조: 표와 뷰의 이름, 설명, 칼럼(형식, 설명), 표끼리의 이어짐. 값은 읽지 않는다.
-- 보여 줄 표를 고르는 규칙과 이어짐을 찾는 규칙은 hojin-dw의 schema-map 함수와 같다.
--   고르기: postgres가 가진 표와 뷰. 확장이 만든 것과 이름이 supabase_로 시작하는 스키마는 뺀다(Supabase가 만든 표는 주인이 postgres가 아니다).
--   이어짐: rule=false 외래 키, rule=true 칼럼 이름(칼럼 둘 이상이 기본 키이고 그 가운데 하나가 외래 키인 표에, 그 칼럼을 이름과 형식까지 모두 가진 표를 잇는다. 그런 표가 여럿이면 잇지 않는다).
create or replace function public.schema_map()
returns jsonb language plpgsql stable set search_path = '' as $$
declare out jsonb;
begin
  if not coalesce((auth.jwt()->'app_metadata'->'blog_admin') = 'true'::jsonb, false) then raise exception 'Not authorized'; end if;
  with rel as (
    select c.oid, n.nspname::text as schema, c.relname::text as name, c.relkind in ('v', 'm') as view, obj_description(c.oid, 'pg_class') as note
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where c.relkind in ('r', 'p', 'v', 'm', 'f') and not c.relispartition
      and pg_get_userbyid(c.relowner) = 'postgres' and n.nspname not like 'supabase\_%'
      and not exists (select 1 from pg_depend d where d.classid = 'pg_class'::regclass and d.objid = c.oid and d.deptype = 'e')
  ), col as (
    select r.oid as rel, a.attnum, a.attname::text as name, format_type(a.atttypid, a.atttypmod) as type, col_description(r.oid, a.attnum) as note
    from rel r join pg_attribute a on a.attrelid = r.oid and a.attnum > 0 and not a.attisdropped
  ), uniq as (
    select k.conrelid as rel, k.contype = 'p' as pk, x.cols
    from pg_constraint k join rel r on r.oid = k.conrelid
    cross join lateral (select array_agg(c.name order by u.o) as cols from unnest(k.conkey) with ordinality u(n, o) join col c on c.rel = k.conrelid and c.attnum = u.n) x
    where k.contype in ('p', 'u')
  ), fk as (
    select k.conrelid as child, k.confrelid as parent, f.cols as child_cols, t.cols as parent_cols
    from pg_constraint k join rel c on c.oid = k.conrelid join rel p on p.oid = k.confrelid
    cross join lateral (select array_agg(c.name order by u.o) as cols from unnest(k.conkey) with ordinality u(n, o) join col c on c.rel = k.conrelid and c.attnum = u.n) f
    cross join lateral (select array_agg(c.name order by u.o) as cols from unnest(k.confkey) with ordinality u(n, o) join col c on c.rel = k.confrelid and c.attnum = u.n) t
    where k.contype = 'f'
  ), line as (
    select u.rel, u.cols, (select array_agg(x order by x) from unnest(u.cols) x) as key
    from uniq u where u.pk and cardinality(u.cols) > 1 and exists (select 1 from fk where fk.child = u.rel and fk.child_cols && u.cols)
  ), owner as (
    select l.rel, l.cols from line l where (select count(*) from line v where v.key = l.key) = 1
  ), link as (
    select child, parent, child_cols, parent_cols, false as rule from fk
    union all
    select r.oid, o.rel, o.cols, o.cols, true
    from owner o join rel r on r.oid <> o.rel and not r.view
    where not exists (select 1 from fk where fk.child = r.oid and fk.parent = o.rel)
      and not exists (
        select 1 from unnest(o.cols) x join col p on p.rel = o.rel and p.name = x
        where not exists (select 1 from col c where c.rel = r.oid and c.name = x and c.type = p.type))
  )
  select jsonb_build_object(
    'tables', coalesce((select jsonb_agg(jsonb_build_object(
       'id', r.schema || '.' || r.name, 'schema', r.schema, 'name', r.name, 'view', r.view, 'note', r.note,
       'key', coalesce((select to_jsonb(u.cols) from uniq u where u.rel = r.oid and u.pk), '[]'::jsonb),
       'columns', (select coalesce(jsonb_agg(jsonb_build_object('name', c.name, 'type', c.type, 'note', c.note) order by c.attnum), '[]'::jsonb) from col c where c.rel = r.oid)
     ) order by r.schema, r.view, r.name) from rel r), '[]'::jsonb),
    'links', coalesce((select jsonb_agg(jsonb_build_object(
       'from', c.schema || '.' || c.name, 'to', p.schema || '.' || p.name, 'fromColumns', l.child_cols, 'toColumns', l.parent_cols, 'rule', l.rule,
       'one', exists (select 1 from uniq u where u.rel = l.child and u.cols <@ l.child_cols)
     ) order by l.rule, c.schema, c.name, p.schema, p.name) from link l join rel c on c.oid = l.child join rel p on p.oid = l.parent), '[]'::jsonb)
  ) into out;
  return out;
end $$;
revoke all on function public.schema_map() from public, anon, authenticated, service_role;
grant execute on function public.schema_map() to authenticated;
