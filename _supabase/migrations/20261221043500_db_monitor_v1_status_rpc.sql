-- hojin-apps: 관제가 DB를 직접 읽는 창구. pg_cron 작업 마지막 실행, http 작업의 마지막 pg_net 응답, 수집 표의 마지막 기록 시각.
create or replace function public.monitor_status()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare out jsonb;
begin
  if not coalesce((auth.jwt()->'app_metadata'->'blog_admin') = 'true'::jsonb, false) then raise exception 'Not authorized'; end if;
  with jobs as (
    select j.jobname, j.schedule, j.active, j.command ~ 'net\.http_post' as http,
           d.status, d.start_time, d.end_time, left(d.return_message, 200) as msg
    from cron.job j
    left join lateral (select x.status, x.start_time, x.end_time, x.return_message from cron.job_run_details x
                       where x.jobid = j.jobid order by x.start_time desc limit 1) d on true
  ), http as (
    select r.status_code, r.timed_out, left(r.error_msg, 200) as err, r.created
    from net._http_response r order by r.created desc limit 1
  )
  select coalesce(jsonb_agg(row order by row->>'name'), '[]'::jsonb) into out from (
    select jsonb_build_object(
      'key', 'apps-job:' || j.jobname, 'kind', 'job',
      'name', case j.jobname when 'parcel-worker' then '택배 조회' when 'clipboard-housekeeping' then '클립보드 정리'
                             when 'parcel-trash-purge' then '택배 휴지통 비우기' else j.jobname end,
      'every_minutes', case when j.schedule = '* * * * *' then 1
                            when j.schedule ~ '^\*/[0-9]+ \* \* \* \*$' then substring(j.schedule from '^\*/([0-9]+)')::int
                            when j.schedule ~ '^[0-9]+ \* \* \* \*$' then 60 end,
      'active', j.active, 'status', j.status,
      'last_at', coalesce(j.end_time, j.start_time),
      'ok', j.status = 'succeeded' and (not j.http or h.status_code is null or (h.status_code between 200 and 299 and not coalesce(h.timed_out, false))),
      'detail', case when j.status is distinct from 'succeeded' then coalesce(j.msg, j.status)
                     when j.http and h.created is not null and not (h.status_code between 200 and 299 and not coalesce(h.timed_out, false))
                       then '응답 ' || coalesce(h.status_code::text, '없음') || coalesce(' · ' || h.err, '') end
    ) as row
    from jobs j left join http h on j.http
    union all
    select jsonb_build_object('key', 'apps-table:iphone_notification_events', 'kind', 'table', 'name', '아이폰 알림', 'active', true,
      'last_at', (select max(ingested_at) from public.iphone_notification_events), 'ok', true)
  ) s;
  return out;
end $$;
revoke all on function public.monitor_status() from public, anon, authenticated, service_role;
grant execute on function public.monitor_status() to authenticated;
