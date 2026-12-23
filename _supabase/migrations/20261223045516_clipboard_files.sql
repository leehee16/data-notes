-- 클립보드 이미지·파일: 파일은 비공개 버킷, 목록은 지금 테이블 (content = 파일 이름)
alter table public.clipboard_items
  add column file_path text, add column file_type text, add column file_size bigint,
  add constraint clipboard_items_file_path_owner check (file_path is null or starts_with(file_path, user_id::text || '/'));
alter table public.clipboard_archive
  add column file_path text, add column file_type text, add column file_size bigint;

grant select (file_path, file_type, file_size), insert (file_path, file_type, file_size) on public.clipboard_items to authenticated;
grant select (file_path, file_type, file_size) on public.clipboard_archive to authenticated;

insert into storage.buckets (id, name, public, file_size_limit) values ('clipboard-files', 'clipboard-files', false, 52428800);

create policy clipboard_files_owner_read on storage.objects for select to authenticated
  using (bucket_id = 'clipboard-files' and (storage.foldername(name))[1] = (select auth.uid())::text
    and ((select auth.jwt())->'app_metadata'->'blog_admin') = 'true'::jsonb);
create policy clipboard_files_owner_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'clipboard-files' and (storage.foldername(name))[1] = (select auth.uid())::text
    and ((select auth.jwt())->'app_metadata'->'blog_admin') = 'true'::jsonb);

-- 기존 함수에 파일 칸만 더함. 바꿀 자리를 못 찾으면 전체를 되돌림.
do $do$
declare
  change record;
  body text;
begin
  for change in select * from (values
    ('public.archive_clipboard_item(uuid)', '(user_id,clipboard_item_id,content,created_at,source,browser,os)',
      '(user_id,clipboard_item_id,content,created_at,source,browser,os,file_path,file_type,file_size)'),
    ('public.archive_clipboard_item(uuid)', 'original.source,original.browser,original.os)',
      'original.source,original.browser,original.os,original.file_path,original.file_type,original.file_size)'),
    ('public.search_clipboard_items(text,text,integer,integer)', $$'browser', a.browser, 'os', a.os, 'kind', a.kind,$$,
      $$'browser', a.browser, 'os', a.os, 'kind', a.kind, 'file_path', a.file_path, 'file_type', a.file_type, 'file_size', a.file_size,$$),
    ('public.search_clipboard_items(text,text,integer,integer)', $$'source', c.source, 'browser', c.browser, 'os', c.os,$$,
      $$'source', c.source, 'browser', c.browser, 'os', c.os, 'file_path', c.file_path, 'file_type', c.file_type, 'file_size', c.file_size,$$),
    ('public.clipboard_archive_trash_page(integer,integer,text)', $$'os',a.os,'kind',a.kind)$$,
      $$'os',a.os,'kind',a.kind,'file_path',a.file_path,'file_type',a.file_type,'file_size',a.file_size)$$),
    -- 파일 항목은 글 분류(규칙·AI·자동 휴지통) 대상에서 뺌
    ('clipboard_private.claim_clipboard_insights(integer,text)', 'where i.deleted_at is null',
      'where i.deleted_at is null and i.file_path is null')
  ) as c(fn, old, new)
  loop
    body := pg_get_functiondef(change.fn::regprocedure);
    if strpos(body, change.old) = 0 then
      raise exception 'not found in %: %', change.fn, change.old;
    end if;
    execute replace(body, change.old, change.new);
  end loop;
end
$do$;

-- 항목(원문·보관본)이 모두 사라진 파일. 실제 삭제는 저장소 API로 함수가 함.
create function public.clipboard_orphan_files() returns setof text
language sql stable security definer set search_path to '' as $$
  select o.name from storage.objects o
  where o.bucket_id = 'clipboard-files' and o.created_at < now() - interval '1 hour'
    and not exists (select 1 from public.clipboard_items i where i.file_path = o.name)
    and not exists (select 1 from public.clipboard_archive a where a.file_path = o.name)
  limit 100
$$;
revoke all on function public.clipboard_orphan_files() from public, anon, authenticated;
grant execute on function public.clipboard_orphan_files() to service_role;

select cron.schedule('clipboard-files-cleanup', '41 * * * *', $$
  select net.http_post(
    url := 'https://wdbkbzholdoenplilwni.supabase.co/functions/v1/clipboard?cleanup=1',
    body := '{}'::jsonb, timeout_milliseconds := 30000)
$$);
