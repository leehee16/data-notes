create schema if not exists iphone_intake_private;
revoke all on schema iphone_intake_private from public, anon, authenticated;
grant usage on schema iphone_intake_private to service_role;
create table iphone_intake_private.keys (
  token_hash bytea primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  app_name text not null check (length(btrim(app_name)) between 1 and 120),
  expires_at timestamptz not null,
  unique (owner_id, app_name)
);
revoke all on iphone_intake_private.keys from public, anon, authenticated, service_role;
grant select on iphone_intake_private.keys to service_role;
grant insert (user_id, event_key, app_name, body, received_at) on public.iphone_notification_events to service_role;
grant select (user_id,event_key) on public.iphone_notification_events to service_role;

create function iphone_intake_private.issue_key(p_app_name text, p_hours int default 168)
returns text language plpgsql security invoker set search_path = '' as $$
declare
  v_key text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  v_owner uuid;
begin
  select id into strict v_owner from auth.users where raw_app_meta_data->>'blog_admin' = 'true';
  if p_app_name is null or length(btrim(p_app_name)) not between 1 and 120 or p_hours is null or p_hours not between 1 and 168 then
    raise exception 'Invalid app or expiration';
  end if;
  insert into iphone_intake_private.keys (token_hash, owner_id, app_name, expires_at)
  values (sha256(convert_to(v_key,'UTF8')), v_owner, btrim(p_app_name), now() + make_interval(hours => p_hours))
  on conflict (owner_id, app_name) do update set token_hash=excluded.token_hash,expires_at=excluded.expires_at;
  return v_key;
end $$;
revoke all on function iphone_intake_private.issue_key(text,int) from public, anon, authenticated, service_role;

create function public.ingest_iphone_notification(p_key text, p_app_name text, p_message text, p_received_at timestamptz)
returns text language plpgsql security invoker set search_path = '' as $$
declare v_owner uuid; v_count int;
begin
  select owner_id into v_owner from iphone_intake_private.keys
  where token_hash = sha256(convert_to(p_key,'UTF8')) and expires_at > now() and app_name = p_app_name;
  if v_owner is null then return 'unauthorized'; end if;
  if p_message is null or length(btrim(p_message)) = 0 or octet_length(p_message) > 8192
    or p_received_at is null or p_received_at > now() + interval '10 minutes'
    or p_received_at < now() - interval '7 days' then return 'invalid'; end if;
  insert into public.iphone_notification_events (user_id,event_key,app_name,body,received_at)
  values (v_owner, substr(encode(sha256(convert_to(jsonb_build_array(p_app_name,p_message,extract(epoch from p_received_at))::text,'UTF8')),'hex'),1,32)::uuid,
    p_app_name, p_message, p_received_at)
  on conflict on constraint iphone_notification_events_unique_event do nothing;
  get diagnostics v_count = row_count;
  return case when v_count = 1 then 'saved' else 'duplicate' end;
end $$;
revoke all on function public.ingest_iphone_notification(text,text,text,timestamptz) from public, anon, authenticated, service_role;
grant execute on function public.ingest_iphone_notification(text,text,text,timestamptz) to service_role;