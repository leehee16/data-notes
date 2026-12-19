create or replace function public.pipeline_ingest_n8n(p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
 c_owner constant uuid := '5b797113-584b-42dd-9347-f527b4a45589';
 c_source constant text := 'home-n8n';
 v_now timestamptz := pg_catalog.now();
 v_inventory jsonb := p_payload->'inventory';
 v_runs jsonb := p_payload->'runs';
 v_complete boolean;
 v_pruned integer;
begin
 if pg_catalog.jsonb_typeof(p_payload) is distinct from 'object'
  or pg_catalog.jsonb_typeof(v_inventory) is distinct from 'array'
  or pg_catalog.jsonb_typeof(v_runs) is distinct from 'array'
  or pg_catalog.jsonb_typeof(p_payload->'complete') is distinct from 'boolean'
  or pg_catalog.octet_length(p_payload::text) > 5000000
  or pg_catalog.jsonb_array_length(v_inventory) > 1000
  or pg_catalog.jsonb_array_length(v_runs) > 1000 then
  raise exception 'invalid pipeline payload';
 end if;
 v_complete := (p_payload->>'complete')::boolean;

 if exists (
  select 1 from pg_catalog.jsonb_array_elements(v_inventory) w
  where pg_catalog.jsonb_typeof(w) is distinct from 'object'
   or (w->>'workflow_id') is null or (w->>'workflow_id') !~ '^[A-Za-z0-9_.:~-]{1,150}$'
   or pg_catalog.char_length(coalesce(w->>'name','')) not between 1 and 240
   or pg_catalog.jsonb_typeof(w->'active') is distinct from 'boolean'
   or pg_catalog.jsonb_typeof(w->'nodes') is distinct from 'array'
   or pg_catalog.jsonb_typeof(w->'edges') is distinct from 'array'
   or pg_catalog.jsonb_array_length(w->'nodes') > 150
   or pg_catalog.jsonb_array_length(w->'edges') > 400
 ) or exists (
  select 1 from pg_catalog.jsonb_array_elements(v_runs) r
  where pg_catalog.jsonb_typeof(r) is distinct from 'object'
   or (r->>'execution_id') is null or (r->>'execution_id') !~ '^[A-Za-z0-9_.:~-]{1,150}$'
   or (r->>'workflow_id') is null
   or pg_catalog.char_length(coalesce(r->>'status','')) not between 1 and 40
 ) then
  raise exception 'invalid pipeline payload rows';
 end if;

 perform public.pipeline_ingest(c_owner, c_source, v_inventory, v_runs, v_complete, v_now);

 delete from public.pipeline_run_history
 where owner_id = c_owner and source_id = c_source
  and coalesce(stopped_at, started_at) < v_now - interval '30 days';
 get diagnostics v_pruned = row_count;

 return pg_catalog.jsonb_build_object(
  'workflows', pg_catalog.jsonb_array_length(v_inventory),
  'runs', pg_catalog.jsonb_array_length(v_runs),
  'complete', v_complete,
  'pruned_runs', v_pruned,
  'observed_at', v_now
 );
end;
$$;

revoke all on function public.pipeline_ingest_n8n(jsonb) from public, anon, authenticated, service_role;
grant execute on function public.pipeline_ingest_n8n(jsonb) to quota_ingest;