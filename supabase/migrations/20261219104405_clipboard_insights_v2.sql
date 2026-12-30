create table if not exists public.clipboard_item_insights (
  clipboard_item_id uuid primary key references public.clipboard_items(id) on delete cascade,
  user_id uuid not null,
  rules_version text not null,
  content_hash text not null,
  status text not null default 'processing' check (status in ('processing','done','failed')),
  source text check (source in ('rules','llm')),
  category text check (category in ('command','access_info','link','idea','todo','note','person','reference','personal_value','test')),
  title text check (title is null or char_length(title) between 1 and 60),
  summary text,
  project text,
  commands text[] not null default '{}',
  hosts text[] not null default '{}',
  urls text[] not null default '{}',
  people text[] not null default '{}',
  tags text[] not null default '{}',
  action_text text,
  depends_on text,
  sensitivity text not null default 'none' check (sensitivity in ('none','internal_address','secret')),
  dedupe_key text,
  keep text check (keep in ('keep','merge','discard')),
  needs_context boolean not null default false,
  confidence real check (confidence is null or confidence between 0 and 1),
  raw jsonb,
  attempts integer not null default 0,
  error text,
  claimed_at timestamptz,
  updated_at timestamptz not null default now()
);
create index if not exists clipboard_item_insights_user_category on public.clipboard_item_insights (user_id, category);
create index if not exists clipboard_item_insights_dedupe on public.clipboard_item_insights (user_id, dedupe_key) where dedupe_key is not null;

alter table public.clipboard_item_insights enable row level security;
revoke all on public.clipboard_item_insights from anon, authenticated, public;
grant select on public.clipboard_item_insights to authenticated;
drop policy if exists clipboard_item_insights_select_owner on public.clipboard_item_insights;
create policy clipboard_item_insights_select_owner on public.clipboard_item_insights
  for select to authenticated
  using (user_id = (select auth.uid())
         and ((((select auth.jwt()) -> 'app_metadata') -> 'blog_admin') = 'true'::jsonb));

create schema if not exists clipboard_private;
grant usage on schema clipboard_private to clipboard_worker;

create or replace function clipboard_private.claim_clipboard_insights(p_limit integer default 10, p_rules_version text default 'organize-v2')
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  picked jsonb;
  ctx jsonb;
begin
  if p_limit is null or p_limit not between 1 and 30 then
    raise exception 'p_limit must be 1..30' using errcode = '22023';
  end if;

  with cand as (
    select i.id, i.user_id, i.content, i.created_at, md5(i.content) h
    from public.clipboard_items i
    left join public.clipboard_item_insights s on s.clipboard_item_id = i.id
    where i.deleted_at is null
      and i.created_at < now() - interval '2 minutes'
      and (
        s.clipboard_item_id is null
        or s.rules_version is distinct from p_rules_version
        or s.content_hash is distinct from md5(i.content)
        or (s.status = 'processing' and s.claimed_at < now() - interval '15 minutes')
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
          attempts = case when s.status = 'failed' and s.rules_version = excluded.rules_version and s.content_hash = excluded.content_hash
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
           'archived', exists (select 1 from public.clipboard_archive a where a.clipboard_item_id = c.id)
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
$$;

create or replace function clipboard_private.save_clipboard_insights(p_rules_version text, p_results jsonb)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  r jsonb;
  saved int := 0;
  failed int := 0;
  arch_id uuid;
  new_run uuid;
  ekey text;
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
      raw = r,
      error = null,
      updated_at = now()
    where clipboard_item_id = (r->>'id')::uuid and status = 'processing' and rules_version = p_rules_version;

    if not found then continue; end if;
    saved := saved + 1;

    select a.id into arch_id from public.clipboard_archive a where a.clipboard_item_id = (r->>'id')::uuid;
    if arch_id is not null then
      ekey := arch_id::text || ':' || p_rules_version || ':' || (select content_hash from public.clipboard_item_insights where clipboard_item_id = (r->>'id')::uuid);
      if not exists (select 1 from public.clipboard_ai_runs where execution_key = ekey) then
        insert into public.clipboard_ai_runs (archive_id, execution_key, job_kind, status, rules_version, started_at, model)
          values (arch_id, ekey, 'organize', 'processing', p_rules_version, now(), r->>'model')
          returning id into new_run;
        insert into public.clipboard_ai_results (run_id, output)
          values (new_run, jsonb_build_object(
            'title', left(coalesce(nullif(btrim(r->>'title'), ''), '저장한 항목'), 60),
            'summary', nullif(btrim(coalesce(r->>'summary', r->>'action_text')), ''),
            'tags', coalesce(r->'tags', '[]'::jsonb),
            'category', r->>'category',
            'project', r->>'project',
            'schema_version', p_rules_version));
        update public.clipboard_ai_runs set status = 'complete', finished_at = now() where id = new_run;
      end if;
    end if;
  end loop;

  return jsonb_build_object('saved', saved, 'failed', failed);
end;
$$;

revoke all on function clipboard_private.claim_clipboard_insights(integer, text) from public, anon, authenticated;
revoke all on function clipboard_private.save_clipboard_insights(text, jsonb) from public, anon, authenticated;
grant execute on function clipboard_private.claim_clipboard_insights(integer, text) to clipboard_worker;
grant execute on function clipboard_private.save_clipboard_insights(text, jsonb) to clipboard_worker;

create or replace function public.search_clipboard_items(p_view text, p_term text, p_offset integer, p_limit integer)
 returns table(item jsonb)
 language plpgsql
 stable
 set search_path to ''
as $function$
declare
  caller_id uuid := (select auth.uid());
  needle text := lower(p_term);
begin
  if p_view is null or p_view not in ('all', 'archive', 'trash')
     or needle is null or char_length(needle) not between 1 and 200
     or p_offset is null or p_offset < 0
     or p_limit is null or p_limit not between 1 and 101 then
    raise exception 'Invalid clipboard search parameters' using errcode = '22023';
  end if;

  if p_view = 'archive' then
    return query
      select jsonb_build_object(
        'id', a.id, 'clipboard_item_id', a.clipboard_item_id, 'content', a.content,
        'created_at', a.created_at, 'archived_at', a.archived_at, 'source', a.source,
        'browser', a.browser, 'os', a.os, 'kind', a.kind,
        'insight', (select to_jsonb(s) - 'raw' - 'user_id' - 'error' - 'attempts' - 'claimed_at' from public.clipboard_item_insights s where s.clipboard_item_id = a.clipboard_item_id and s.status = 'done')
      )
      from public.clipboard_archive as a
      where a.user_id = caller_id and (
        strpos(lower(a.content), needle) > 0
        or exists (
          select 1 from public.clipboard_item_memos as m
          where m.user_id = caller_id and m.clipboard_item_id = a.clipboard_item_id
            and strpos(lower(m.memo), needle) > 0
        )
        or exists (
          select 1 from public.clipboard_item_insights as s
          where s.user_id = caller_id and s.clipboard_item_id = a.clipboard_item_id and s.status = 'done'
            and strpos(lower(concat_ws(' ', s.title, s.category, s.project, s.summary, s.action_text,
                   array_to_string(s.tags, ' '), array_to_string(s.commands, ' '), array_to_string(s.hosts, ' '))), needle) > 0
        )
      )
      order by a.archived_at desc, a.id desc
      offset p_offset limit p_limit;
  else
    return query
      select jsonb_build_object(
        'id', c.id, 'content', c.content, 'created_at', c.created_at,
        'source', c.source, 'browser', c.browser, 'os', c.os,
        'updated_at', c.updated_at, 'deleted_at', c.deleted_at,
        'insight', (select to_jsonb(s) - 'raw' - 'user_id' - 'error' - 'attempts' - 'claimed_at' from public.clipboard_item_insights s where s.clipboard_item_id = c.id and s.status = 'done')
      )
      from public.clipboard_items as c
      where c.user_id = caller_id and ((p_view = 'trash') = (c.deleted_at is not null)) and (
        strpos(lower(c.content), needle) > 0
        or exists (
          select 1 from public.clipboard_item_memos as m
          where m.user_id = caller_id and m.clipboard_item_id = c.id
            and strpos(lower(m.memo), needle) > 0
        )
        or exists (
          select 1 from public.clipboard_item_insights as s
          where s.user_id = caller_id and s.clipboard_item_id = c.id and s.status = 'done'
            and strpos(lower(concat_ws(' ', s.title, s.category, s.project, s.summary, s.action_text,
                   array_to_string(s.tags, ' '), array_to_string(s.commands, ' '), array_to_string(s.hosts, ' '))), needle) > 0
        )
      )
      order by case when p_view = 'trash' then c.deleted_at else c.created_at end desc, c.id desc
      offset p_offset limit p_limit;
  end if;
end;
$function$;
