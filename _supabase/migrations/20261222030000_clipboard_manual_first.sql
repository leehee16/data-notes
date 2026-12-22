-- 클립보드 정리 v4: 사람이 먼저 분류, AI는 요청할 때만 (호진 12-22 "이대로 만들기")
-- 규칙이 못 고른 항목은 status 'unsorted'(분류 전). 사람이 고르면 source 'manual'. 'AI로 넘기기'는 status 'ai_requested'.
alter table public.clipboard_item_insights
  drop constraint clipboard_item_insights_status_check,
  add constraint clipboard_item_insights_status_check check (status = any (array['processing','done','failed','unsorted','ai_requested'])),
  drop constraint clipboard_item_insights_source_check,
  add constraint clipboard_item_insights_source_check check (source = any (array['rules','llm','manual'])),
  add column if not exists ai_requested_at timestamptz;

create or replace function clipboard_private.claim_clipboard_insights(p_limit integer default 10, p_rules_version text default 'organize-v2')
 returns jsonb language plpgsql security definer set search_path to ''
as $function$
declare
  picked jsonb;
  ctx jsonb;
begin
  if p_limit is null or p_limit not between 1 and 30 then
    raise exception 'p_limit must be 1..30' using errcode = '22023';
  end if;

  update public.clipboard_item_insights s
     set status = 'failed', error = '3번 처리했지만 저장까지 가지 못함', updated_at = now()
   where s.status = 'processing' and s.claimed_at < now() - interval '15 minutes' and s.attempts >= 3;

  with cand as (
    select i.id, i.user_id, i.content, i.created_at, md5(i.content) h,
           (s.ai_requested_at is not null) ai_requested,
           case when s.source = 'manual' then s.category end manual_category
    from public.clipboard_items i
    left join public.clipboard_item_insights s on s.clipboard_item_id = i.id
    where i.deleted_at is null
      and i.created_at < now() - interval '2 minutes'
      and (
        s.clipboard_item_id is null
        -- 사람이 고른 분류는 규칙이 바뀌거나 글이 바뀌어도 다시 돌리지 않음
        or (s.source is distinct from 'manual' and s.status <> 'ai_requested'
            and (s.rules_version is distinct from p_rules_version or s.content_hash is distinct from md5(i.content)))
        or s.status = 'ai_requested'
        or (s.status = 'processing' and s.claimed_at < now() - interval '15 minutes' and s.attempts < 3)
        or (s.status = 'failed' and s.attempts < 3)
      )
    order by i.created_at, i.id
    limit p_limit
    for update of i skip locked
  ), up as (
    insert into public.clipboard_item_insights as s (clipboard_item_id, user_id, rules_version, content_hash, status, attempts, claimed_at, updated_at)
    select c.id, c.user_id, p_rules_version, c.h, 'processing', 1, now(), now() from cand c
    on conflict (clipboard_item_id) do update
      set rules_version = excluded.rules_version,
          content_hash = excluded.content_hash,
          status = 'processing',
          attempts = case when s.status in ('failed', 'processing') and s.rules_version = excluded.rules_version and s.content_hash = excluded.content_hash
                          then s.attempts + 1 else 1 end,
          error = null,
          claimed_at = now(),
          updated_at = now()
    returning s.clipboard_item_id
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', c.id,
           'content', left(c.content, 4000),
           'content_hash', c.h,
           'created_at', c.created_at,
           'archived', exists (select 1 from public.clipboard_archive a where a.clipboard_item_id = c.id),
           'ai_requested', c.ai_requested,
           'manual_category', c.manual_category
         ) order by c.created_at), '[]'::jsonb)
  into picked
  from cand c join up u on u.clipboard_item_id = c.id;

  select coalesce(jsonb_agg(jsonb_build_object('id', n.id, 'content', left(n.content, 300), 'created_at', n.created_at) order by n.created_at), '[]'::jsonb)
  into ctx
  from public.clipboard_items n
  where n.deleted_at is null
    and not (n.id::text in (select x->>'id' from jsonb_array_elements(picked) x))
    and exists (
      select 1 from jsonb_array_elements(picked) x
      where n.created_at between (x->>'created_at')::timestamptz - interval '2 minutes'
                             and (x->>'created_at')::timestamptz + interval '2 minutes'
    );

  return jsonb_build_object('rules_version', p_rules_version, 'items', picked, 'context', ctx);
end;
$function$;

create or replace function clipboard_private.save_clipboard_insights(p_rules_version text, p_results jsonb)
 returns jsonb language plpgsql security definer set search_path to ''
as $function$
declare
  r jsonb;
  saved int := 0;
  failed int := 0;
begin
  if jsonb_typeof(p_results) is distinct from 'array' then
    raise exception 'p_results must be a JSON array' using errcode = '22023';
  end if;

  for r in select * from jsonb_array_elements(p_results) loop
    if coalesce((r->>'ok')::boolean, false) is false then
      update public.clipboard_item_insights
        set status = 'failed', error = left(coalesce(r->>'error', 'unknown'), 500), updated_at = now()
        where clipboard_item_id = (r->>'id')::uuid and status = 'processing' and rules_version = p_rules_version;
      failed := failed + found::int;
      continue;
    end if;

    -- 규칙이 못 고른 항목: AI에 보내지 않고 분류 전으로 둠
    if coalesce((r->>'unsorted')::boolean, false) then
      update public.clipboard_item_insights set
        status = 'unsorted', source = null, category = null, title = null, summary = null, project = null,
        commands = '{}', hosts = '{}', urls = '{}', people = '{}', tags = '{}', action_text = null, depends_on = null,
        sensitivity = 'none', dedupe_key = null, keep = 'keep', needs_context = false, confidence = null,
        raw = r, error = null, updated_at = now()
      where clipboard_item_id = (r->>'id')::uuid and status = 'processing' and rules_version = p_rules_version;
      if found then saved := saved + 1; end if;
      continue;
    end if;

    update public.clipboard_item_insights set
      status = 'done',
      source = r->>'source',
      category = r->>'category',
      title = left(nullif(btrim(r->>'title'), ''), 60),
      summary = nullif(btrim(r->>'summary'), ''),
      project = nullif(r->>'project', ''),
      commands = coalesce(array(select jsonb_array_elements_text(coalesce(r->'commands','[]'))), '{}'),
      hosts = coalesce(array(select jsonb_array_elements_text(coalesce(r->'hosts','[]'))), '{}'),
      urls = coalesce(array(select jsonb_array_elements_text(coalesce(r->'urls','[]'))), '{}'),
      people = coalesce(array(select jsonb_array_elements_text(coalesce(r->'people','[]'))), '{}'),
      tags = coalesce(array(select jsonb_array_elements_text(coalesce(r->'tags','[]')) limit 3), '{}'),
      action_text = nullif(btrim(r->>'action_text'), ''),
      depends_on = nullif(btrim(r->>'depends_on'), ''),
      sensitivity = coalesce(r->>'sensitivity', 'none'),
      dedupe_key = nullif(r->>'dedupe_key', ''),
      keep = r->>'keep',
      needs_context = coalesce((r->>'needs_context')::boolean, false),
      confidence = (r->>'confidence')::real,
      ai_requested_at = null,
      raw = r,
      error = null,
      updated_at = now()
    where clipboard_item_id = (r->>'id')::uuid and status = 'processing' and rules_version = p_rules_version;

    if not found then continue; end if;
    saved := saved + 1;
  end loop;

  return jsonb_build_object('saved', saved, 'failed', failed);
end;
$function$;

-- 화면에서 직접 종류 고르기
create or replace function public.set_clipboard_item_category(p_item_id uuid, p_category text)
 returns boolean language plpgsql security definer set search_path to ''
as $function$
declare
  caller_id uuid := (select auth.uid());
  item public.clipboard_items%rowtype;
begin
  if caller_id is null or ((select auth.jwt())->'app_metadata'->'blog_admin') is distinct from 'true'::jsonb then
    return false;
  end if;
  if p_category is null or p_category <> all (array['note','person','reference','access_info','command','link','personal_value']) then
    return false;
  end if;
  select c.* into item from public.clipboard_items c where c.id = p_item_id and c.user_id = caller_id and c.deleted_at is null;
  if not found then return false; end if;

  insert into public.clipboard_item_insights as s (clipboard_item_id, user_id, rules_version, content_hash, status, source, category, keep, attempts, updated_at)
  values (item.id, caller_id, 'manual', md5(item.content), 'done', 'manual', p_category, 'keep', 0, now())
  on conflict (clipboard_item_id) do update
    set status = case when s.status in ('ai_requested', 'processing') then s.status else 'done' end,
        source = 'manual', category = p_category, keep = 'keep', error = null, updated_at = now();
  return true;
end;
$function$;

-- 'AI로 넘기기': 다음 5분 실행에서 LLM이 이름과 할 일을 채움
create or replace function public.request_clipboard_item_ai(p_item_id uuid)
 returns boolean language plpgsql security definer set search_path to ''
as $function$
declare
  caller_id uuid := (select auth.uid());
  item public.clipboard_items%rowtype;
begin
  if caller_id is null or ((select auth.jwt())->'app_metadata'->'blog_admin') is distinct from 'true'::jsonb then
    return false;
  end if;
  select c.* into item from public.clipboard_items c where c.id = p_item_id and c.user_id = caller_id and c.deleted_at is null;
  if not found then return false; end if;

  insert into public.clipboard_item_insights as s (clipboard_item_id, user_id, rules_version, content_hash, status, attempts, ai_requested_at, updated_at)
  values (item.id, caller_id, 'manual', md5(item.content), 'ai_requested', 0, now(), now())
  on conflict (clipboard_item_id) do update
    set status = 'ai_requested', ai_requested_at = now(), attempts = 0, error = null, updated_at = now()
    where s.status <> 'processing';
  return true;
end;
$function$;

revoke all on function public.set_clipboard_item_category(uuid, text) from public, anon;
revoke all on function public.request_clipboard_item_ai(uuid) from public, anon;
grant execute on function public.set_clipboard_item_category(uuid, text) to authenticated;
grant execute on function public.request_clipboard_item_ai(uuid) to authenticated;
