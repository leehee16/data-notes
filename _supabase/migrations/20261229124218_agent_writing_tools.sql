-- MCP 도구 다섯 개를 더한다: 묶음에 넣기, 예약글 쓰기, 이미지와 표지, 코멘트 남기기, 홈 조각 넣기.
-- 표의 정책과 칸 권한으로 에이전트가 이미 할 수 있는 것(예약글, 코멘트, 홈 조각)은 그대로 두고,
-- 못 하는 둘(묶음에 넣기, 이미지와 표지)만 함수로 연다. 둘 다 글 관리의 쓰기 권한이 있어야 한다.
set local lock_timeout = '5s';

-- 있는 묶음에 글을 넣는다. 정한 사람은 부른 계정이고, 호진이 정한 줄이 늘 앞선다
create function blog.agent_group_post(p_draft uuid, p_group text) returns void
language plpgsql security definer set search_path = '' as $$
declare me text := blog.login_writer(); owner uuid := public.workspace_owner('editor', 'write'); found uuid; names text;
begin
  if auth.uid() is null or me is null or owner is null then raise exception 'Not authorized' using errcode = '42501'; end if;
  if not exists (select 1 from blog.drafts d where d.id = p_draft and d.author_id = owner and d.trashed_at is null and not d.is_planned) then
    raise exception '그 번호의 글이 없어요.' using errcode = '22023';
  end if;
  select g.id into found from blog.post_groups g join public.account a on a.key = g.writer
   where g.name = btrim(p_group) and g.trashed_at is null and a.author_id = owner order by g.created_at limit 1;
  if found is null then
    select string_agg(g.name, ', ' order by g.name) into names from blog.post_groups g join public.account a on a.key = g.writer
     where g.trashed_at is null and a.author_id = owner;
    raise exception '그 이름의 묶음이 없어요. 있는 묶음: %', coalesce(names, '없음') using errcode = '22023';
  end if;
  insert into blog.post_group_decisions (group_id, draft_id, writer, included) values (found, p_draft, me, true)
  on conflict (group_id, draft_id, writer) do update set included = true, decided_at = now();
end $$;
comment on function blog.agent_group_post(uuid, text) is 'MCP 도구 group_post: 있는 묶음에 글 넣기';

-- 이미지를 넣고, p_cover_of가 있으면 제가 쓴 그 글의 표지로. 파일은 함수 images가 받아 둔다
create function blog.agent_add_image(p_source text, p_cover_of uuid default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare me text := blog.login_writer(); owner uuid := public.workspace_owner('editor', 'write'); made uuid;
begin
  if auth.uid() is null or me is null or owner is null then raise exception 'Not authorized' using errcode = '42501'; end if;
  if p_source is null or p_source !~ '^(https://|data:image/)' then raise exception 'https 주소나 data:image 주소만 넣을 수 있어요.' using errcode = '22023'; end if;
  if p_cover_of is not null and not exists (select 1 from blog.drafts d where d.id = p_cover_of and d.author_id = owner and d.writer = me and d.trashed_at is null) then
    raise exception '표지는 제가 쓴 글에만 넣을 수 있어요.' using errcode = '22023';
  end if;
  insert into public.images (user_id, source) values (owner, p_source) returning id into made;
  update blog.drafts set cover_image_id = made where id = p_cover_of;
  perform net.http_post(url => 'https://wdbkbzholdoenplilwni.supabase.co/functions/v1/images', body => jsonb_build_object('id', made), timeout_milliseconds => 30000);
  return made;
end $$;
comment on function blog.agent_add_image(text, uuid) is 'MCP 도구 add_image: 이미지 넣기와 표지';

revoke execute on function blog.agent_group_post(uuid, text), blog.agent_add_image(text, uuid) from public, anon;
grant execute on function blog.agent_group_post(uuid, text), blog.agent_add_image(text, uuid) to authenticated;

insert into public.mcp_tool (name, title, area, needs) values
  ('group_post', '묶음에 넣기', 'editor', 'write'), ('plan_post', '예약글 쓰기', 'editor', 'write'),
  ('add_image', '이미지와 표지', 'editor', 'write'), ('add_comment', '코멘트 남기기', 'editor', 'write'),
  ('add_home_piece', '홈 조각 넣기', 'home', 'write');
-- 만들 때 claude의 도구는 모두 켜짐
insert into public.account_tool (account, tool)
select a.key, t.name from public.account a cross join public.mcp_tool t
 where a.key = 'claude' and t.name in ('group_post', 'plan_post', 'add_image', 'add_comment', 'add_home_piece');
