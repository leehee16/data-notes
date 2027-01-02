-- 엔티티 상위 칸과 이름 규칙(#495).
-- 상위는 하나이고 "한 종류"와 "일부"를 나누지 않는다.
-- 같은 주인, 같은 유형의 쓰는 중인 엔티티끼리는 이름과 별칭이 겹치지 않는다(비교는 blog.entity_key). 보관한 것은 비교에서 빠진다.
set local lock_timeout = '5s';

alter table blog.entities
  add column parent_id uuid,
  add constraint entities_id_owner unique (id, owner_id),
  add constraint entities_parent_fkey foreign key (parent_id, owner_id) references blog.entities (id, owner_id),
  add constraint entities_parent_not_self check (parent_id <> id);
create index entities_parent on blog.entities(parent_id) where parent_id is not null;
grant insert(parent_id), update(parent_id) on blog.entities to authenticated;

-- 전각 괄호와 특수 공백도 같은 글자로 보고 막는다.
create function blog.entity_labels_ok(labels text[]) returns boolean
language sql immutable strict set search_path = '' as $fn$
  select coalesce(bool_and(normalize(label, NFKC) !~ '[\[\]\n\r\v\f\u0085\u2028\u2029]|[[:space:]]{2}'), true)
  from unnest(labels) label
$fn$;
revoke all on function blog.entity_labels_ok(text[]) from public, anon;
grant execute on function blog.entity_labels_ok(text[]) to authenticated, service_role;
alter table blog.entities add constraint entities_labels_check
  check (blog.entity_labels_ok(array_prepend(name, aliases)));

-- 다른 사람이 못 보는 줄과도 겹침과 순환을 봐야 해서 security definer 로 바꾼다.
create or replace function blog.prepare_entity() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  clash text;
begin
  new.name := btrim(new.name);
  new.kind := btrim(new.kind);
  -- 이름을 바꾸면 옛 이름을 별칭에 남긴다.
  if tg_op = 'UPDATE' and blog.entity_key(new.name) <> blog.entity_key(old.name) then
    new.aliases := array_append(new.aliases, old.name);
  end if;
  new.aliases := array(
    select label from (
      select distinct on (blog.entity_key(a)) btrim(a) as label, pos
      from unnest(new.aliases) with ordinality as t(a,pos)
      where blog.entity_key(a) not in ('', blog.entity_key(new.name))
      order by blog.entity_key(a), pos
    ) clean order by pos
  );
  if tg_op = 'UPDATE' then new.revision := old.revision + 1; end if;

  -- 한 주인의 엔티티 저장을 차례로 세워, 동시에 저장해도 겹침과 순환이 생기지 않게 한다.
  perform pg_advisory_xact_lock(hashtextextended('blog.entities:' || new.owner_id::text, 0));

  if new.parent_id is not null and (tg_op = 'INSERT' or new.parent_id is distinct from old.parent_id) then
    if exists (
      with recursive up(id, parent_id) as (
        select e.id, e.parent_id from blog.entities e where e.id = new.parent_id
        union
        select e.id, e.parent_id from blog.entities e join up on e.id = up.parent_id
      )
      select from up where up.id = new.id or up.parent_id = new.id
    ) then
      raise exception '자기 자신이나 자기 아래 엔티티는 상위로 둘 수 없어요.' using errcode = '23514';
    end if;
  end if;

  -- 이름, 별칭, 유형이 바뀌거나 보관을 풀 때만 본다. 설명만 고치는 저장은 막지 않는다.
  if new.archived_at is null and (tg_op = 'INSERT' or new.name is distinct from old.name
      or new.aliases is distinct from old.aliases or new.kind is distinct from old.kind
      or old.archived_at is not null) then
    select mine.label into clash
      from unnest(array_prepend(new.name, new.aliases)) with ordinality as mine(label, pos)
     where exists (
       select from blog.entities e cross join unnest(array_prepend(e.name, e.aliases)) theirs(label)
        where e.owner_id = new.owner_id and e.kind = new.kind and e.archived_at is null and e.id <> new.id
          and blog.entity_key(theirs.label) = blog.entity_key(mine.label))
     order by mine.pos limit 1;
    if clash is not null then
      raise exception '이미 있는 이름이나 별칭이에요: %', clash using errcode = '23505';
    end if;
  end if;
  return new;
end $$;
revoke all on function blog.prepare_entity() from public, anon, authenticated;

comment on column blog.entities.parent_id is '상위 엔티티. 이 엔티티가 상위의 한 종류이거나 일부. 비어 있으면 맨 위';
comment on column blog.entities.name is '대표 이름. 같은 유형의 다른 엔티티 이름·별칭과 겹치지 않는다';
comment on column blog.entities.aliases is '별칭. 대소문자, 전각, 공백만 다른 것은 하나만 남는다. 이름을 바꾸면 옛 이름이 들어온다';
comment on function blog.entity_labels_ok(text[]) is '이름·별칭에 쓸 수 있는 글자인지: 줄바꿈, 이어진 공백, [ ] 없음';

notify pgrst, 'reload schema';
