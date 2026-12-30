-- 엔티티(#238). 원본은 비공개 레포 hojin-infra의 hojin-apps/sql/blog/entities.sql.
-- 태그가 사라져도 엔티티가 남는다. 이름과 별칭은 검색용이고 참조에는 id만 쓴다.
create table blog.entities (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default public.workspace_owner('editor','write'),
  created_by uuid not null default auth.uid(),
  name text not null check (name ~ '[^[:space:]]'),
  kind text not null check (kind ~ '[^[:space:]]'),
  description text,
  official_url text check (official_url ~* '^https?://[^/?#[:space:]]+[^[:space:]]*$'),
  aliases text[] not null default '{}',
  archived_at timestamptz,
  revision bigint not null default 1
);
create index entities_owner on blog.entities(owner_id, archived_at);
alter table blog.entities enable row level security;
revoke all on blog.entities from public, anon, authenticated, service_role;
grant select on blog.entities to authenticated, service_role;
grant insert(name, kind, description, official_url, aliases),
      update(name, kind, description, official_url, aliases, archived_at)
  on blog.entities to authenticated;

create policy entity_read on blog.entities for select to authenticated using (
  owner_id = (select public.workspace_owner('editor','read'))
  and (archived_at is null or owner_id = (select public.workspace_owner('editor','manage'))
    or (created_by = (select auth.uid()) and owner_id = (select public.workspace_owner('editor','write'))))
);
create policy entity_create on blog.entities for insert to authenticated with check (
  owner_id = (select public.workspace_owner('editor','write')) and created_by = (select auth.uid())
);
-- 소유자와 작성자는 열 권한으로 고정한다. 수정 조건은 변경 후에도 적용된다.
create policy entity_edit on blog.entities for update to authenticated using (
  owner_id = (select public.workspace_owner('editor','manage'))
  or (owner_id = (select public.workspace_owner('editor','write')) and created_by = (select auth.uid()))
);

create function blog.entity_key(value text) returns text
language sql immutable strict set search_path = '' as $$
  select regexp_replace(lower(normalize(value, NFKC)), '[[:space:]]+', '', 'g')
$$;
revoke all on function blog.entity_key(text) from public, anon;
grant execute on function blog.entity_key(text) to authenticated, service_role;

-- 한 엔티티 안에서만 같은 별칭을 합친다. 처음 입력한 표기와 순서를 유지한다.
create function blog.prepare_entity() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.name := btrim(new.name);
  new.kind := btrim(new.kind);
  new.aliases := array(
    select label from (
      select distinct on (blog.entity_key(a)) btrim(a) as label, pos
      from unnest(new.aliases) with ordinality as t(a,pos)
      where blog.entity_key(a) not in ('', blog.entity_key(new.name))
      order by blog.entity_key(a), pos
    ) clean order by pos
  );
  if tg_op = 'UPDATE' then new.revision := old.revision + 1; end if;
  return new;
end $$;
revoke all on function blog.prepare_entity() from public, anon, authenticated;
create trigger prepare_entity before insert or update on blog.entities
  for each row execute function blog.prepare_entity();

-- 단어마다 대표 이름 또는 별칭 중 하나에 포함되면 된다. 와일드카드도 일반 글자로 찾는다.
create function blog.search_entities(p_query text)
returns table(id uuid, name text, kind text, description text, aliases text[])
language sql stable security invoker set search_path = '' as $$
  with words as (
    select blog.entity_key(w) as word
      from regexp_split_to_table(normalize(p_query, NFKC), '[[:space:]]+') w
      where blog.entity_key(w) <> ''
  )
  select n.id, n.name, n.kind, n.description, n.aliases
    from blog.entities n
   where n.archived_at is null and exists (select from words)
     and not exists (
       select from words where not exists (
         select from unnest(array_prepend(n.name,n.aliases)) label
          where strpos(blog.entity_key(label), word) > 0
       )
     )
   order by n.name, n.kind, n.id
$$;
revoke all on function blog.search_entities(text) from public, anon;
grant execute on function blog.search_entities(text) to authenticated, service_role;

comment on table blog.entities is '엔티티. 한 줄 = 글에서 다시 쓰는 대상 하나(서비스, 사람, 기술, 장소). 태그가 없어져도 남는다';
comment on column blog.entities.id is '엔티티 번호. 이름이 바뀌어도 그대로고, 본문은 이 번호로 가리킨다';
comment on column blog.entities.owner_id is '작업공간 주인';
comment on column blog.entities.created_by is '등록한 계정';
comment on column blog.entities.name is '대표 이름';
comment on column blog.entities.kind is '유형';
comment on column blog.entities.description is '설명';
comment on column blog.entities.official_url is '공식 주소';
comment on column blog.entities.aliases is '별칭. 대소문자, 전각, 공백만 다른 것은 하나만 남는다';
comment on column blog.entities.archived_at is '보관한 때. 비어 있으면 쓰는 중';
comment on column blog.entities.revision is '고칠 때 id와 함께 조건으로 보낸다. 변경 0건이면 다시 읽는다';
comment on function blog.entity_key(text) is '이름 비교용 글자: 전각과 대소문자, 공백 차이를 없앤다';
comment on function blog.search_entities(text) is '이름이나 별칭에 검색어가 모두 든 엔티티. 보관한 것은 빠지고 읽기 권한 안에서만';
