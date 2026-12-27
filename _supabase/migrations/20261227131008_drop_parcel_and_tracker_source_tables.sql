-- 타임라인의 택배 줄과 기록 잔디의 소스·분류 규칙 화면이 운영에서 빠진 뒤에만 적용한다.
-- 줄과 구조, 함수는 작업공간 채널 폴더 apps-schema/backup/ 에 남긴다.

-- 백업한 뒤로 줄이 늘었으면 멈춘다.
do $$ begin
  if (select count(*) from public.parcel_lookups) <> 5
    or exists (select 1 from public.tracker_sources) or exists (select 1 from public.tracker_source_rules)
    or exists (select 1 from public.tracker_entries where source_id is not null or source_event_id is not null) then
    raise exception '백업한 뒤에 줄이 바뀌었다';
  end if;
end $$;

-- 1. 택배
select cron.unschedule('parcel-worker');
select cron.unschedule('parcel-trash-purge');
drop function public.parcel_choose(uuid, text);
drop function public.parcel_claim();
drop function public.parcel_finish(uuid, uuid, text, jsonb);
drop function public.parcel_purge_trash(integer);
drop function public.parcel_retry(uuid, text);
drop function public.parcel_trash(uuid, boolean);
drop table public.parcel_lookups;

-- 2. 기록 잔디의 소스와 분류 규칙(둘 다 비어 있다)
-- tracker_entries의 source_id, source_event_id 칸은 기록 잔디와 대시보드 체크가 읽고 있어 남긴다.
drop table public.tracker_source_rules;
alter table public.tracker_entries drop constraint tracker_entries_source_fk;
drop table public.tracker_sources;

notify pgrst, 'reload schema';
