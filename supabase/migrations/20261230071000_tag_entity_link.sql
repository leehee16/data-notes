-- 태그와 엔티티 연결(#289). 원본은 비공개 레포 hojin-infra의 hojin-apps/sql/blog/tag_entity_link.sql.
-- 연결은 사람이 확인해 붙인 것만 생긴다. 이름이 같다는 이유로 자동 연결·병합하지 않는다.
-- 본문 언급(((ref:UUID)))은 태그를 만들지 않고, 태그를 지워도 본문은 바뀌지 않는다.
-- 연결은 공유 표 public.tag에 열을 얹지 않고 blog.tag_entities 한 줄로 둔다.
-- 태그가 사라지면(사용처가 없어져 지워지면) 연결 줄도 함께 사라지고 엔티티는 남는다.
-- 같은 이름으로 태그를 다시 만들어도 이전 연결은 자동 승계되지 않는다.

create table blog.tag_entities (
  tag_id uuid primary key references public.tag(id) on delete cascade,
  entity_id uuid not null unique references blog.entities(id) on delete cascade
);
comment on table blog.tag_entities is '태그와 엔티티의 연결. 한 줄 = 태그 하나와 엔티티 하나의 연결. 사람이 확인해 붙인 것만';
comment on column blog.tag_entities.tag_id is '태그 번호(public.tag.id). 태그 하나에 엔티티 하나까지';
comment on column blog.tag_entities.entity_id is '엔티티 번호(blog.entities.id). 엔티티 하나에 태그 하나까지';

alter table blog.tag_entities enable row level security;
revoke all on blog.tag_entities from public, anon, authenticated, service_role;
grant select on blog.tag_entities to authenticated, service_role;
-- 연결 자체는 editor를 읽을 수 있는 계정이 본다. 엔티티 이름은 blog.entities의 권한을 그대로 따른다.
create policy tag_entity_read on blog.tag_entities for select to authenticated using (
  (select public.workspace_owner('editor', 'read')) is not null
);

-- 연결·해제는 editor write 권한으로 한다. 이미 다른 엔티티에 연결된 태그는 확인 없이 바꾸지 않는다.
create function blog.set_tag_entity(p_tag_id uuid, p_entity_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_owner uuid; v_current uuid;
begin
  v_owner := public.workspace_owner('editor', 'write');
  if v_owner is null then
    raise exception 'Not authorized' using errcode = '42501';
  end if;
  perform 1 from public.tag where id = p_tag_id for update;
  if not found then
    raise exception '태그가 없어요.' using errcode = 'PT404';
  end if;
  select entity_id into v_current from blog.tag_entities where tag_id = p_tag_id;
  if p_entity_id is null then
    delete from blog.tag_entities where tag_id = p_tag_id;
    return;
  end if;
  if v_current is not null and v_current <> p_entity_id then
    raise exception '이미 다른 엔티티에 연결된 태그예요. 먼저 연결을 해제해 주세요.' using errcode = 'PT409';
  end if;
  if not exists (
    select 1 from blog.entities
     where id = p_entity_id and archived_at is null and owner_id = v_owner
  ) then
    raise exception '연결할 수 있는 엔티티가 없어요.' using errcode = 'PT404';
  end if;
  if exists (select 1 from blog.tag_entities where entity_id = p_entity_id and tag_id <> p_tag_id) then
    raise exception '이미 다른 태그가 연결된 엔티티예요. 먼저 그 연결을 해제해 주세요.' using errcode = 'PT409';
  end if;
  insert into blog.tag_entities (tag_id, entity_id) values (p_tag_id, p_entity_id)
  on conflict (tag_id) do nothing;
end $$;
revoke all on function blog.set_tag_entity(uuid, uuid) from public, anon;
grant execute on function blog.set_tag_entity(uuid, uuid) to authenticated;
comment on function blog.set_tag_entity(uuid, uuid) is '태그를 엔티티에 연결하거나(p_entity_id 있음) 해제한다(비어 있음). 이미 연결된 태그는 확인 없이 바꾸지 않는다';

-- 엔티티 상세: 주제인 글(tag)과 언급한 글(mention)을 따로 본다. 두 역할을 가진 글은 두 줄로 나온다.
-- 읽을 수 있는 글만 나온다. 휴지통 글은 빠지고, 보관한 엔티티의 주제 글도 빠진다.
create view blog.entity_post_roles with (security_invoker = true) as
select l.entity_id, x.draft_id, 'tag'::text as role
  from blog.tag_entities l
  join blog.draft_tags x on x.tag_id = l.tag_id
  join blog.drafts d on d.id = x.draft_id
  join blog.entities n on n.id = l.entity_id
 where d.trashed_at is null and n.archived_at is null
   and d.author_id = (select public.workspace_owner('editor', 'read'))
   and n.owner_id = d.author_id
union all
select distinct r.entity_id, r.draft_id, 'mention'::text as role
  from blog.draft_entity_refs r
 where r.entity_id is not null;
revoke all on blog.entity_post_roles from public, anon, authenticated, service_role;
grant select on blog.entity_post_roles to authenticated;
comment on view blog.entity_post_roles is '한 줄 = 엔티티 하나와 글 하나의 역할 하나. tag는 주제 태그, mention은 본문 언급. 두 역할을 가진 글은 두 줄';

notify pgrst, 'reload schema';
