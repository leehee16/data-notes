-- 태그를 표 하나(public.tag)로. 글 태그(blog.tags)와 프로덕트 태그(purchase.tags)를 합친다. (#217)
-- blog.tags, purchase.tags라는 이름은 public.tag를 보는 뷰가 된다. 먼저 배포된 화면과 MCP 함수가 그대로 읽는다.
-- 옛 표는 *_before_217로 남긴다. 확인한 뒤 따로 지운다.
set local lock_timeout = '5s';

create table public.tag (
  id uuid primary key default gen_random_uuid(),
  name text not null constraint tag_name_check check (name = btrim(name) and char_length(name) between 1 and 40)
);
create unique index tag_name_key on public.tag (blog.tag_key(name));
comment on table public.tag is '태그. 한 줄 = 태그 하나. 글과 프로덕트가 같이 쓴다. 어디에도 안 붙으면 없어진다';
comment on column public.tag.id is '태그 번호';
comment on column public.tag.name is '화면에 보이는 이름. 대소문자와 전각 차이만 있으면 같은 태그다';

-- ---- 옮기기. 글 태그는 번호를 그대로, 프로덕트 태그는 같은 이름이 있으면 그 태그로
insert into public.tag (id, name) select id, name from blog.tags;
insert into public.tag (name) select p.name from purchase.tags p
 where not exists (select 1 from public.tag t where blog.tag_key(t.name) = blog.tag_key(p.name));

alter table blog.draft_tags drop constraint draft_tags_tag_id_fkey,
  add constraint draft_tags_tag_id_fkey foreign key (tag_id) references public.tag(id) on delete cascade;

alter table purchase.product_tags add column shared_tag_id uuid;
update purchase.product_tags x set shared_tag_id = t.id
  from purchase.tags o join public.tag t on blog.tag_key(t.name) = blog.tag_key(o.name)
 where o.tag_id = x.tag_id;
alter table purchase.product_tags drop constraint product_tags_pkey, drop column tag_id;
alter table purchase.product_tags rename column shared_tag_id to tag_id;
alter table purchase.product_tags alter column tag_id set not null,
  add constraint product_tags_pkey primary key (product_number, tag_id),
  add constraint product_tags_tag_id_fkey foreign key (tag_id) references public.tag(id) on delete cascade;
create index product_tags_tag_id on purchase.product_tags (tag_id);
comment on column purchase.product_tags.tag_id is '태그 번호(public.tag.id)';

-- ---- 옛 표는 남기고, 옛 이름은 뷰로
drop trigger copy_tag_name on blog.tags;
alter table blog.tags rename to tags_before_217;
alter table purchase.tags rename to tags_before_217;
revoke all on blog.tags_before_217, purchase.tags_before_217 from authenticated;
comment on table blog.tags_before_217 is '합치기 전의 글 태그. 확인한 뒤 지운다';
comment on table purchase.tags_before_217 is '합치기 전의 프로덕트 태그. 확인한 뒤 지운다';

create view blog.tags with (security_invoker = true) as select id, name from public.tag;
create view purchase.tags with (security_invoker = true) as select id as tag_id, name from public.tag;
comment on view blog.tags is '글 화면이 읽는 태그. public.tag 그대로';
comment on view purchase.tags is '프로덕트 화면이 읽는 태그. public.tag 그대로';

-- ---- 어디에도 안 붙은 태그는 없앤다
create function public.drop_left_tag() returns trigger language plpgsql security definer set search_path to ''
as $$
begin
  delete from public.tag g where g.id = old.tag_id
    and not exists (select 1 from blog.draft_tags x where x.tag_id = g.id)
    and not exists (select 1 from purchase.product_tags x where x.tag_id = g.id);
  return null;
end $$;
drop trigger drop_left_tag on blog.draft_tags;
drop function blog.drop_left_tag();
create trigger drop_left_tag after delete on blog.draft_tags for each row execute function public.drop_left_tag();
create trigger drop_left_tag after delete on purchase.product_tags for each row execute function public.drop_left_tag();

-- ---- 글 저장과 이름 바꾸기
create or replace function blog.link_tags() returns trigger language plpgsql security definer set search_path to ''
as $$
begin
  insert into public.tag (name) select btrim(t) from unnest(new.topics) t on conflict do nothing;
  delete from blog.draft_tags x using public.tag g
    where x.draft_id = new.id and g.id = x.tag_id and blog.tag_key(g.name) not in (select blog.tag_key(t) from unnest(new.topics) t);
  insert into blog.draft_tags (draft_id, tag_id)
    select new.id, g.id from public.tag g where blog.tag_key(g.name) in (select blog.tag_key(t) from unnest(new.topics) t)
    on conflict do nothing;
  return null;
end $$;
create trigger copy_tag_name after update of name on public.tag for each row
  when (old.name is distinct from new.name) execute function blog.copy_tag_name();

-- 지우기(p_into가 비면 태그만 빠진다)와 합치기(p_into로 바꾼다). 글과 프로덕트가 같이 바뀐다
create or replace function blog.remove_tag(p_id uuid, p_into uuid default null) returns void language plpgsql security definer set search_path to ''
as $$
declare v_name text; v_into text;
begin
  if (auth.jwt()->'app_metadata'->'blog_admin') is distinct from 'true'::jsonb then
    raise exception 'Admin required' using errcode = '42501';
  end if;
  perform 1 from public.tag where id in (p_id, p_into) for update;
  select name into v_name from public.tag where id = p_id;
  select name into v_into from public.tag where id = p_into;
  if v_name is null or p_id = p_into or p_into is not null and v_into is null then
    raise exception '태그가 없어요.' using errcode = 'PT404';
  end if;
  insert into purchase.change_log (target_table, target_id, field, before_value, after_value)
    select 'product_tags', x.product_number, 'tag', v_name, v_into from purchase.product_tags x where x.tag_id = p_id;
  if p_into is not null then
    insert into purchase.product_tags (product_number, tag_id, picked_by, picked_at)
      select product_number, p_into, picked_by, picked_at from purchase.product_tags where tag_id = p_id
      on conflict do nothing;
  end if;
  perform blog.replace_tag_name(p_id, v_name, v_into);
  delete from public.tag where id = p_id;
end $$;

create or replace function purchase.set_product_tag(p_numbers text[], p_name text, p_on boolean) returns void language plpgsql set search_path to '' as $function$
declare v_tag uuid; v_name text; v_changed text[];
begin
  if not purchase.is_owner() then raise exception 'Not authorized' using errcode = '42501'; end if;
  if coalesce(cardinality(p_numbers), 0) = 0 or p_on is null then raise exception 'Nothing to change' using errcode = '22023'; end if;
  if p_on then insert into public.tag (name) values (btrim(p_name)) on conflict do nothing; end if;
  select t.id, t.name into v_tag, v_name from public.tag t where blog.tag_key(t.name) = blog.tag_key(p_name);
  if v_tag is null then return; end if;
  if p_on then
    with put as (insert into purchase.product_tags (product_number, tag_id, picked_by) select distinct n, v_tag, 'hojin' from unnest(p_numbers) n on conflict do nothing returning product_number)
      select array_agg(product_number order by product_number) into v_changed from put;
  else
    with gone as (delete from purchase.product_tags x where x.tag_id = v_tag and x.product_number = any (p_numbers) returning x.product_number)
      select array_agg(product_number order by product_number) into v_changed from gone;
  end if;
  insert into purchase.change_log (target_table, target_id, field, before_value, after_value)
    select 'product_tags', n, 'tag', case when not p_on then v_name end, case when p_on then v_name end from unnest(v_changed) n;
end $function$;

-- ---- 권한
alter table public.tag enable row level security;
revoke all on public.tag from public, anon, authenticated;
grant all on public.tag to service_role;
grant select, insert (name), update (name) on public.tag to authenticated;
create policy tag_read on public.tag for select to authenticated using (
  (select auth.jwt() -> 'app_metadata' -> 'blog_admin') = 'true'::jsonb
  or (select public.readable_workspace('editor')) is not null
  or (select purchase.can_read()));
create policy tag_add on public.tag for insert to authenticated with check ((select purchase.is_owner()));
create policy tag_rename on public.tag for update to authenticated
  using ((select auth.jwt() -> 'app_metadata' -> 'blog_admin') = 'true'::jsonb)
  with check ((select auth.jwt() -> 'app_metadata' -> 'blog_admin') = 'true'::jsonb);

revoke all on blog.tags, purchase.tags from public, anon, authenticated;
grant select on blog.tags, purchase.tags to authenticated;
grant update (name) on blog.tags to authenticated;
grant all on blog.tags, purchase.tags to service_role;
revoke all on function public.drop_left_tag() from public, anon, authenticated;

notify pgrst, 'reload schema';
