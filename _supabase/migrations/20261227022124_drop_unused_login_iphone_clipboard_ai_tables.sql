-- 앱도 n8n도 쓰지 않는 표 6개와 그 표만 쓰던 함수를 지운다.
-- 줄과 구조, 함수는 작업공간 채널 폴더 apps-schema/backup/ 에 남겨 두었다(되살리기-표6개.sql).

-- 백업한 뒤 새 줄이 생겼으면 멈춘다.
do $$ begin
  if (select count(*) from public.clipboard_ai_runs) > 21
    or (select count(*) from public.clipboard_ai_results) > 21
    or exists (select 1 from public.clipboard_item_memos)
    or exists (select 1 from public.iphone_notification_events)
    or exists (select 1 from iphone_intake_private.keys)
    or exists (select 1 from public.login_codes where expires_at > now()) then
    raise exception '백업한 뒤 줄이 바뀌었다';
  end if;
end $$;

-- 1. 지울 표를 읽던 함수 셋: 화면에 나오는 값은 그대로
drop function public.clipboard_archive_states(uuid[], uuid[]);
create function public.clipboard_archive_states(source_ids uuid[], archive_ids uuid[])
 returns table(archive_id uuid, clipboard_item_id uuid)
 language sql
 stable
 set search_path to ''
as $function$
  select a.id, a.clipboard_item_id
  from public.clipboard_archive a
  where a.user_id = coalesce(public.readable_workspace('clipboard'), (select auth.uid()))
    and (a.clipboard_item_id = any(source_ids) or a.id = any(archive_ids));
$function$;
revoke all on function public.clipboard_archive_states(uuid[], uuid[]) from public, anon;
grant execute on function public.clipboard_archive_states(uuid[], uuid[]) to authenticated, service_role;

-- search_clipboard_items와 clipboard_housekeeping에서 메모 표를 보던 부분만 뺀다.
do $x$ declare d text; begin
  d := pg_get_functiondef('public.search_clipboard_items(text,text,integer,integer)'::regprocedure);
  d := regexp_replace(d, '        or exists \(\n          select 1 from public\.clipboard_item_memos as m\n[^\n]*\n[^\n]*\n        \)\n', '', 'g');
  if d ~ 'memos' then raise exception 'search_clipboard_items에 메모 표가 남았다'; end if;
  execute d;
  d := pg_get_functiondef('clipboard_private.clipboard_housekeeping(integer)'::regprocedure);
  d := regexp_replace(d, '  delete from public\.clipboard_item_memos m\n[^;]*;\n\n', '');
  if d ~ 'memos' then raise exception 'clipboard_housekeeping에 메모 표가 남았다'; end if;
  execute d;
end $x$;

-- 2. 함수
drop function public.issue_login_code(text);
drop function public.use_login_code(text);
drop function public.ingest_iphone_notification(text, text, text, timestamptz);
drop function iphone_intake_private.issue_key(text, integer);
drop function public.claim_clipboard_ai_run(uuid);
drop function public.complete_clipboard_ai_run(uuid, jsonb);
drop function public.clipboard_ai_result_history(uuid);
drop function public.request_clipboard_item_ai(uuid);
drop function public.set_clipboard_item_category(uuid, text);
drop function clipboard_private.notify_n8n_archive_insert();

-- 3. 표
drop table public.login_codes;
drop table public.iphone_notification_events;
drop table iphone_intake_private.keys;
drop table public.clipboard_ai_results;
drop table public.clipboard_ai_runs;
drop table public.clipboard_item_memos;
drop schema iphone_intake_private;

-- 4. 지운 표의 트리거가 쓰던 함수
drop function public.require_clipboard_ai_output();
drop function public.signal_clipboard_ai_run_change();
drop function public.track_clipboard_item_memo();

notify pgrst, 'reload schema';
