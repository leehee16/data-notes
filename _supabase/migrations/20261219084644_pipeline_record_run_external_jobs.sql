alter table public.pipeline_inventory
  add column if not exists expected_every_minutes integer
  check (expected_every_minutes is null or expected_every_minutes between 1 and 525600);

alter table public.pipeline_run_history
  add column if not exists detail jsonb
  check (detail is null or (pg_catalog.jsonb_typeof(detail) = 'object' and pg_catalog.octet_length(detail::text) <= 4096));

create or replace function public.pipeline_record_run(p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  c_owner constant uuid := '5b797113-584b-42dd-9347-f527b4a45589';
  c_sources constant text[] := array['home-systemd', 'claude-routine'];
  c_statuses constant text[] := array['running', 'success', 'error', 'crashed', 'canceled'];
  v_now timestamptz := pg_catalog.now();
  v_source text := p_payload->>'source';
  v_job jsonb := p_payload->'job';
  v_run jsonb := p_payload->'run';
  v_job_id text;
  v_name text;
  v_every integer;
  v_exec text;
  v_status text;
  v_started timestamptz;
  v_stopped timestamptz;
  v_mode text;
  v_detail jsonb;
  v_pruned integer;
begin
  if pg_catalog.jsonb_typeof(p_payload) is distinct from 'object'
   or pg_catalog.octet_length(p_payload::text) > 16384
   or v_source is null or not (v_source = any (c_sources))
   or pg_catalog.jsonb_typeof(v_job) is distinct from 'object'
   or pg_catalog.jsonb_typeof(v_run) is distinct from 'object' then
    raise exception 'invalid run payload';
  end if;

  v_job_id := v_job->>'id';
  v_name := coalesce(v_job->>'name', v_job_id);
  v_exec := v_run->>'id';
  v_status := v_run->>'status';
  v_mode := v_run->>'mode';
  v_detail := v_run->'detail';

  if v_job_id is null or v_job_id !~ '^[A-Za-z0-9_.:~-]{1,150}$'
   or pg_catalog.char_length(v_name) not between 1 and 240
   or v_exec is null or v_exec !~ '^[A-Za-z0-9_.:~-]{1,150}$'
   or v_status is null or not (v_status = any (c_statuses))
   or (v_mode is not null and pg_catalog.char_length(v_mode) > 40)
   or (v_detail is not null and pg_catalog.jsonb_typeof(v_detail) not in ('object', 'null'))
   or (v_job ? 'expected_every_minutes' and pg_catalog.jsonb_typeof(v_job->'expected_every_minutes') is distinct from 'number') then
    raise exception 'invalid run fields';
  end if;
  if pg_catalog.jsonb_typeof(v_detail) = 'null' then v_detail := null; end if;
  v_every := (v_job->>'expected_every_minutes')::integer;

  v_started := (v_run->>'started_at')::timestamptz;
  v_stopped := (v_run->>'stopped_at')::timestamptz;
  if v_started is null
   or v_started > v_now + interval '10 minutes'
   or (v_stopped is not null and (v_stopped < v_started or v_stopped > v_now + interval '10 minutes'))
   or (v_status <> 'running' and v_stopped is null) then
    raise exception 'invalid run times';
  end if;

  if not exists (select 1 from public.pipeline_inventory
                 where owner_id = c_owner and source_id = v_source and workflow_id = v_job_id)
     and (select pg_catalog.count(*) from public.pipeline_inventory
          where owner_id = c_owner and source_id = v_source) >= 50 then
    raise exception 'too many jobs for source';
  end if;

  insert into public.pipeline_sync_sources(owner_id, source_id, last_seen_at, last_full_scan_at)
  values (c_owner, v_source, v_now, null)
  on conflict (owner_id, source_id) do update
    set last_seen_at = greatest(public.pipeline_sync_sources.last_seen_at, excluded.last_seen_at);

  insert into public.pipeline_inventory(owner_id, source_id, workflow_id, name, active, present, nodes, edges, synced_at, expected_every_minutes)
  values (c_owner, v_source, v_job_id, v_name, true, true, '[]', '[]', v_now, v_every)
  on conflict (owner_id, source_id, workflow_id) do update
    set name = excluded.name, active = true, present = true, synced_at = excluded.synced_at,
        expected_every_minutes = coalesce(excluded.expected_every_minutes, public.pipeline_inventory.expected_every_minutes);

  insert into public.pipeline_run_history(owner_id, source_id, workflow_id, execution_id, status, started_at, stopped_at, mode, detail)
  values (c_owner, v_source, v_job_id, v_exec, v_status, v_started, v_stopped, v_mode, v_detail)
  on conflict (owner_id, source_id, execution_id) do update
    set status = excluded.status, started_at = excluded.started_at, stopped_at = excluded.stopped_at,
        mode = excluded.mode, detail = excluded.detail
    where public.pipeline_run_history.stopped_at is null
       or excluded.stopped_at >= public.pipeline_run_history.stopped_at;

  delete from public.pipeline_run_history
  where owner_id = c_owner and source_id = v_source
    and coalesce(stopped_at, started_at) < v_now - interval '30 days';
  get diagnostics v_pruned = row_count;

  return pg_catalog.jsonb_build_object('source', v_source, 'job', v_job_id, 'run', v_exec,
                                       'status', v_status, 'pruned_runs', v_pruned, 'observed_at', v_now);
end;
$function$;

revoke all on function public.pipeline_record_run(jsonb) from public, anon, authenticated;
grant execute on function public.pipeline_record_run(jsonb) to service_role;