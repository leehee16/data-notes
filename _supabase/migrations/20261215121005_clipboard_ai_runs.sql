-- One row per pipeline attempt, with results independent of the archived original.
create table public.clipboard_ai_runs (
  id uuid primary key default gen_random_uuid(),
  archive_id uuid not null references public.clipboard_archive(id) on delete cascade,
  job_kind text not null default 'organize' check (job_kind ~ '^[a-z][a-z0-9_]{0,39}$'),
  execution_key text not null check (char_length(execution_key) between 1 and 200),
  status text not null default 'pending' check (status in ('pending','processing','complete','failed')),
  model text,
  rules_version text,
  result jsonb check (result is null or jsonb_typeof(result) = 'object'),
  error_code text check (error_code is null or char_length(error_code) between 1 and 80),
  created_at timestamptz not null default now(),
  started_at timestamptz,
  finished_at timestamptz,
  unique(archive_id, job_kind, execution_key),
  check (status <> 'complete' or (result is not null and finished_at is not null)),
  check (status <> 'failed' or (error_code is not null and finished_at is not null))
);
create index clipboard_ai_runs_recent_idx
on public.clipboard_ai_runs(archive_id,job_kind,created_at desc,id desc);
create index clipboard_ai_runs_success_idx
on public.clipboard_ai_runs(archive_id,job_kind,created_at desc,id desc) where status = 'complete';

alter table public.clipboard_ai_runs enable row level security;
revoke all on table public.clipboard_ai_runs from public,anon,authenticated;
grant select on table public.clipboard_ai_runs to authenticated;
create policy clipboard_ai_runs_select_owner on public.clipboard_ai_runs
for select to authenticated using (
  (((select auth.jwt()) -> 'app_metadata') -> 'blog_admin') = 'true'::jsonb
  and exists (select 1 from public.clipboard_archive a
    where a.id = archive_id and a.user_id = (select auth.uid()))
);

-- Read just the latest status for requested rows; missing history means "saved, not processed".
create function public.clipboard_archive_states(source_ids uuid[], archive_ids uuid[])
returns table(archive_id uuid, clipboard_item_id uuid, status text)
language sql stable security invoker set search_path = ''
as $$
  select a.id, a.clipboard_item_id, r.status
  from public.clipboard_archive a
  left join lateral (
    select s.status from public.clipboard_ai_runs s
    where s.archive_id = a.id and s.job_kind = 'organize'
    order by s.created_at desc,s.id desc limit 1
  ) r on true
  where a.user_id = (select auth.uid())
    and (a.clipboard_item_id = any(source_ids) or a.id = any(archive_ids));
$$;
revoke all on function public.clipboard_archive_states(uuid[],uuid[]) from public,anon,authenticated;
grant execute on function public.clipboard_archive_states(uuid[],uuid[]) to authenticated;

-- Trigger-only function: do not expose it as a browser RPC; send no status or clipboard text.
create function public.signal_clipboard_ai_run_change()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare owner_id uuid;
begin
  if new.job_kind <> 'organize' then return null; end if;
  select a.user_id into owner_id from public.clipboard_archive a where a.id = new.archive_id;
  if owner_id is not null then
    perform realtime.send('{}'::jsonb,'changed','clipboard:' || owner_id::text,true);
  end if;
  return null;
end;
$$;
revoke all on function public.signal_clipboard_ai_run_change() from public,anon,authenticated;
create trigger clipboard_ai_run_change after insert or update of status,result
on public.clipboard_ai_runs for each row execute function public.signal_clipboard_ai_run_change();

-- Compatibility: the old archive AI columns are intentionally left untouched and unused by the new UI.
