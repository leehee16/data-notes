create table public.pipeline_inventory (
 owner_id uuid not null references auth.users(id) on delete cascade,
 source_id text not null,
 workflow_id text not null,
 name text not null check (char_length(name) between 1 and 240),
 active boolean not null,
 present boolean not null default true,
 nodes jsonb not null default '[]' check (jsonb_typeof(nodes)='array' and octet_length(nodes::text)<=131072),
 edges jsonb not null default '[]' check (jsonb_typeof(edges)='array' and octet_length(edges::text)<=131072),
 synced_at timestamptz not null,
 primary key(owner_id,source_id,workflow_id)
);
create table public.pipeline_run_history (
 owner_id uuid not null,
 source_id text not null,
 workflow_id text not null,
 execution_id text not null,
 status text not null check (char_length(status) between 1 and 40),
 started_at timestamptz,
 stopped_at timestamptz,
 mode text,
 primary key(owner_id,source_id,execution_id),
 foreign key(owner_id,source_id,workflow_id) references public.pipeline_inventory(owner_id,source_id,workflow_id) on delete cascade
);
create index pipeline_run_latest on public.pipeline_run_history(owner_id,source_id,workflow_id,started_at desc nulls last,execution_id);
alter table public.pipeline_inventory enable row level security;
alter table public.pipeline_run_history enable row level security;
revoke all on public.pipeline_inventory,public.pipeline_run_history from public,anon,authenticated;
grant select on public.pipeline_inventory,public.pipeline_run_history to authenticated;
grant select,insert,update on public.pipeline_inventory,public.pipeline_run_history to service_role;
create policy pipeline_inventory_owner on public.pipeline_inventory for select to authenticated
 using(owner_id=(select auth.uid()) and ((select auth.jwt())->'app_metadata'->'blog_admin')='true'::jsonb);
create policy pipeline_run_history_owner on public.pipeline_run_history for select to authenticated
 using(owner_id=(select auth.uid()) and ((select auth.jwt())->'app_metadata'->'blog_admin')='true'::jsonb);

create table public.pipeline_sync_sources (
 owner_id uuid not null references auth.users(id) on delete cascade,
 source_id text not null,
 last_seen_at timestamptz not null,
 last_full_scan_at timestamptz,
 primary key(owner_id,source_id)
);
alter table public.pipeline_sync_sources enable row level security;
revoke all on public.pipeline_sync_sources from public,anon,authenticated;
grant select on public.pipeline_sync_sources to authenticated;
grant select,insert,update on public.pipeline_sync_sources to service_role;
create policy pipeline_sync_source_owner on public.pipeline_sync_sources for select to authenticated
 using(owner_id=(select auth.uid()) and ((select auth.jwt())->'app_metadata'->'blog_admin')='true'::jsonb);
create function public.pipeline_ingest(p_account uuid,p_source text,p_inventory jsonb,p_runs jsonb,p_inventory_complete boolean,p_observed_at timestamptz)
returns void language plpgsql security invoker set search_path='' as $$
begin
 if pg_catalog.jsonb_typeof(p_inventory) is distinct from 'array' or pg_catalog.jsonb_typeof(p_runs) is distinct from 'array' or p_observed_at is null or length(p_source) not between 1 and 120 then raise exception 'invalid ingestion'; end if;
 insert into public.pipeline_sync_sources(owner_id,source_id,last_seen_at,last_full_scan_at)
 values(p_account,p_source,p_observed_at,case when p_inventory_complete then p_observed_at end)
 on conflict(owner_id,source_id) do update set last_seen_at=greatest(public.pipeline_sync_sources.last_seen_at,excluded.last_seen_at),
 last_full_scan_at=greatest(public.pipeline_sync_sources.last_full_scan_at,excluded.last_full_scan_at);
 insert into public.pipeline_inventory(owner_id,source_id,workflow_id,name,active,nodes,edges,synced_at,present)
 select p_account,p_source,i.workflow_id,i.name,i.active,coalesce(i.nodes,'[]'),coalesce(i.edges,'[]'),p_observed_at,true
 from pg_catalog.jsonb_to_recordset(p_inventory) i(workflow_id text,name text,active boolean,nodes jsonb,edges jsonb)
 on conflict(owner_id,source_id,workflow_id) do update set name=excluded.name,active=excluded.active,nodes=excluded.nodes,edges=excluded.edges,synced_at=excluded.synced_at,present=true
 where public.pipeline_inventory.synced_at<=excluded.synced_at;
 if p_inventory_complete then
  update public.pipeline_inventory w set present=false,synced_at=p_observed_at
  where owner_id=p_account and source_id=p_source and synced_at<p_observed_at
  and not exists (select 1 from pg_catalog.jsonb_array_elements(p_inventory) i where i->>'workflow_id'=w.workflow_id);
 end if;
 insert into public.pipeline_run_history(owner_id,source_id,workflow_id,execution_id,status,started_at,stopped_at,mode)
 select p_account,p_source,r.workflow_id,r.execution_id,r.status,r.started_at,r.stopped_at,r.mode
 from pg_catalog.jsonb_to_recordset(p_runs) r(workflow_id text,execution_id text,status text,started_at timestamptz,stopped_at timestamptz,mode text)
 join public.pipeline_inventory w on w.owner_id=p_account and w.source_id=p_source and w.workflow_id=r.workflow_id
 on conflict(owner_id,source_id,execution_id) do update set status=excluded.status,started_at=excluded.started_at,stopped_at=excluded.stopped_at,mode=excluded.mode
 where public.pipeline_run_history.stopped_at is null or excluded.stopped_at>=public.pipeline_run_history.stopped_at;
end;
$$;
revoke all on function public.pipeline_ingest(uuid,text,jsonb,jsonb,boolean,timestamptz) from public,anon,authenticated,service_role;
grant execute on function public.pipeline_ingest(uuid,text,jsonb,jsonb,boolean,timestamptz) to service_role;
