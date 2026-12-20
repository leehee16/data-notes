-- Run the parcel-worker edge function every minute from inside hojin-apps.
-- The function authenticates with the public (legacy anon) key (verify_jwt) and uses the
-- built-in service role only inside Supabase; the queue (next_at, lease) decides
-- what is due, so an extra call only processes rows that are already due.
create extension if not exists pg_cron;
create extension if not exists pg_net;
select cron.schedule('parcel-worker', '* * * * *', $$
  select net.http_post(
    url := 'https://wdbkbzholdoenplilwni.supabase.co/functions/v1/parcel-worker',
    headers := jsonb_build_object('content-type','application/json','authorization','Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6IndkYmtiemhvbGRvZW5wbGlsd25pIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTcwNDA5MjIsImV4cCI6MjExMjYxNjkyMn0.NyCAF3x31bDh4Cyp9nKWouTZxhYvFC38arMli-n7zuc'),
    body := '{}'::jsonb,
    timeout_milliseconds := 110000
  ) where exists (select 1 from public.parcel_lookups where state in ('searching','tracking') and next_at <= now());
$$);
