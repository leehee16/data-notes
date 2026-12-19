-- Immutable successful output for one attempt. An intentional retry creates another run.
create table public.clipboard_ai_results (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null unique references public.clipboard_ai_runs(id) on delete cascade,
  output jsonb not null check (jsonb_typeof(output) = 'object'),
  created_at timestamptz not null default now()
);
alter table public.clipboard_ai_results enable row level security;
revoke all on table public.clipboard_ai_results from public,anon,authenticated;
grant select on table public.clipboard_ai_results to authenticated;
create policy clipboard_ai_results_select_owner on public.clipboard_ai_results
for select to authenticated using (
  (((select auth.jwt()) -> 'app_metadata') -> 'blog_admin') = 'true'::jsonb
  and exists (
    select 1 from public.clipboard_ai_runs r
    join public.clipboard_archive a on a.id=r.archive_id
    where r.id = clipboard_ai_results.run_id and a.user_id = (select auth.uid())
  )
);

-- Preserve any legacy output; leave the old column in place for compatibility.
insert into public.clipboard_ai_results (run_id,output,created_at)
select r.id,r.result,coalesce(r.finished_at,r.created_at)
from public.clipboard_ai_runs r where r.status='complete' and r.result is not null
on conflict (run_id) do nothing;

alter table public.clipboard_ai_runs
  drop constraint clipboard_ai_runs_check,
  add constraint clipboard_ai_runs_complete_finished_check
  check (status <> 'complete' or finished_at is not null);

create function public.require_clipboard_ai_output()
returns trigger language plpgsql security invoker set search_path = ''
as $$
begin
  if new.status = 'complete' and not exists
    (select 1 from public.clipboard_ai_results result where result.run_id = new.id) then
    raise exception 'A completed clipboard run must have a result' using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke all on function public.require_clipboard_ai_output() from public,anon,authenticated;
create trigger clipboard_ai_run_requires_output
before insert or update of status on public.clipboard_ai_runs
for each row execute function public.require_clipboard_ai_output();

-- Future n8n worker calls this once per successful run; the transaction saves both changes.
-- No user or worker credential is granted here. Existing run output cannot be overwritten.
create function public.complete_clipboard_ai_run(p_run_id uuid,p_output jsonb)
returns uuid language plpgsql security invoker set search_path = ''
as $$
declare run_status text; result_id uuid;
begin
  if p_output is null or jsonb_typeof(p_output) is distinct from 'object' then
    raise exception 'Clipboard AI output must be a JSON object' using errcode='22023';
  end if;
  select status into run_status from public.clipboard_ai_runs where id=p_run_id for update;
  if run_status is null or run_status = 'failed' then
    raise exception 'This clipboard run cannot be completed' using errcode='22023';
  end if;
  if run_status = 'complete' then
    select id into result_id from public.clipboard_ai_results where run_id = p_run_id;
    return result_id;
  end if;
  insert into public.clipboard_ai_results(run_id,output) values(p_run_id,p_output)
  returning id into result_id;
  update public.clipboard_ai_runs set status='complete',finished_at=now()
  where id=p_run_id;
  return result_id;
end;
$$;
revoke all on function public.complete_clipboard_ai_run(uuid,jsonb) from public,anon,authenticated;

create function public.clipboard_ai_result_history(p_archive_id uuid)
returns table(result_id uuid, output jsonb, completed_at timestamptz)
language sql stable security invoker set search_path = ''
as $$
  select a.id,a.output,coalesce(r.finished_at,a.created_at)
  from public.clipboard_ai_runs r join public.clipboard_ai_results a on a.run_id=r.id
  join public.clipboard_archive owner_archive on owner_archive.id=r.archive_id
  where r.archive_id=p_archive_id and r.job_kind='organize' and r.status='complete'
    and owner_archive.user_id = (select auth.uid())
    and (((select auth.jwt()) -> 'app_metadata') -> 'blog_admin') = 'true'::jsonb
  order by r.created_at desc,r.id desc
  limit 10;
$$;
revoke all on function public.clipboard_ai_result_history(uuid) from public,anon,authenticated;
grant execute on function public.clipboard_ai_result_history(uuid) to authenticated;

