-- 이미지: 글과 물건이 같이 쓰는 저장소 하나.
--   images: 이미지 하나가 한 줄. 파일은 비공개 버킷 images에 둔다.
--   thing_images: 물건 하나에 붙인 이미지 하나가 한 줄.
--   blog_publication_images: 공개된 글 하나가 쓰는 이미지 하나가 한 줄. 공개할 때 글에서 읽어 저절로 채운다.
--   방문자는 지금 공개된 글이 쓰는 이미지만 읽는다. 글을 '나만 보기'로 돌리거나 휴지통에 넣으면 이미지도 닫힌다.
--   글 속에서는 ```image 상자에 이미지 번호를 적는다(docs/agent-writing.md).
create table public.images (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  file_path text unique,
  small_path text unique,
  file_type text,
  width integer,
  height integer,
  source text,
  created_at timestamptz not null default now(),
  check (file_path is not null or source is not null),
  check (starts_with(file_path, user_id::text || '/') and starts_with(small_path, user_id::text || '/'))
);
create index images_user_idx on public.images (user_id, created_at desc, id);
comment on table public.images is '이미지 하나가 한 줄. 글과 물건이 같이 쓴다';
comment on column public.images.id is '글 속 ```image 상자와 thing_images가 가리키는 번호';
comment on column public.images.file_path is '버킷 images 안의 자리. source에서 아직 못 받았으면 비어 있음';
comment on column public.images.small_path is '목록에 쓰는 작은 그림(긴 쪽 480px). 없으면 file_path를 씀';
comment on column public.images.file_type is '파일 종류. 예: image/jpeg';
comment on column public.images.width is '가로 픽셀';
comment on column public.images.height is '세로 픽셀';
comment on column public.images.source is '에이전트가 주소로 넣은 이미지의 원래 주소. 직접 올렸으면 비어 있음';
comment on column public.images.created_at is '넣은 때';

create table public.thing_images (
  thing_id text not null,
  image_id uuid not null references public.images(id) on delete cascade,
  added_at timestamptz not null default now(),
  primary key (thing_id, image_id)
);
create index thing_images_image_idx on public.thing_images (image_id);
comment on table public.thing_images is '물건 하나에 붙인 이미지 하나가 한 줄. 먼저 붙인 것이 대표 사진';
comment on column public.thing_images.thing_id is '기록 DB(hojin-dw) gold.thing의 thing_id. 직접 등록한 물건을 산 기록과 이으면 번호가 바뀌어서 데이터 채우기 화면이 여기도 옮김';
comment on column public.thing_images.image_id is '붙인 이미지';
comment on column public.thing_images.added_at is '붙인 때';

create table public.blog_publication_images (
  draft_id uuid not null references public.blog_publications(draft_id) on delete cascade,
  image_id uuid not null references public.images(id) on delete cascade,
  primary key (draft_id, image_id)
);
create index blog_publication_images_image_idx on public.blog_publication_images (image_id);
comment on table public.blog_publication_images is '공개된 글 하나가 쓰는 이미지 하나가 한 줄. 트리거가 채우므로 직접 고치지 않음';
comment on column public.blog_publication_images.draft_id is '공개된 글';
comment on column public.blog_publication_images.image_id is '그 글이 쓰는 이미지';

create function public.blog_sync_publication_images() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.blog_publication_images where draft_id = new.draft_id;
  insert into public.blog_publication_images (draft_id, image_id)
  select distinct new.draft_id, i.id
  from unnest(new.paragraphs) p
  cross join lateral regexp_matches(p, '^ {0,3}```image(?:[ \t][^\n]*)?\n\s*([0-9a-fA-F]{8}(?:-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12})\s*$', 'gn') m
  join public.images i on i.id = m[1]::uuid
  join public.blog_drafts d on d.id = new.draft_id and d.author_id = i.user_id;
  return new;
end $$;
revoke execute on function public.blog_sync_publication_images() from public, anon, authenticated;
create trigger blog_sync_publication_images after insert or update of paragraphs on public.blog_publications
for each row execute function public.blog_sync_publication_images();

alter table public.images enable row level security;
alter table public.thing_images enable row level security;
alter table public.blog_publication_images enable row level security;
revoke all on public.images, public.thing_images, public.blog_publication_images from public, anon, authenticated;
grant select on public.images, public.thing_images, public.blog_publication_images to authenticated;
grant insert (id, file_path, small_path, file_type, width, height) on public.images to authenticated;
grant insert, delete on public.thing_images to authenticated;
grant update (thing_id) on public.thing_images to authenticated;
grant select (id, file_path, small_path, file_type, width, height) on public.images to anon;
grant select on public.blog_publication_images to anon;

create policy images_owner on public.images to authenticated
  using (user_id = (select auth.uid()) and ((select auth.jwt())->'app_metadata'->'blog_admin') = 'true'::jsonb)
  with check (user_id = (select auth.uid()) and ((select auth.jwt())->'app_metadata'->'blog_admin') = 'true'::jsonb);
create policy thing_images_owner on public.thing_images to authenticated
  using (((select auth.jwt())->'app_metadata'->'blog_admin') = 'true'::jsonb and exists (select 1 from public.images i where i.id = image_id and i.user_id = (select auth.uid())))
  with check (((select auth.jwt())->'app_metadata'->'blog_admin') = 'true'::jsonb and exists (select 1 from public.images i where i.id = image_id and i.user_id = (select auth.uid())));
create policy published_read on public.blog_publication_images for select to anon, authenticated
  using (exists (select 1 from public.blog_publications p where p.draft_id = blog_publication_images.draft_id));
create policy published_read on public.images for select to anon, authenticated
  using (exists (select 1 from public.blog_publication_images p where p.image_id = images.id));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values ('images', 'images', false, 52428800, '{image/*}');
create policy images_owner_read on storage.objects for select to authenticated
  using (bucket_id = 'images' and (storage.foldername(name))[1] = (select auth.uid())::text
    and ((select auth.jwt())->'app_metadata'->'blog_admin') = 'true'::jsonb);
create policy images_owner_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'images' and (storage.foldername(name))[1] = (select auth.uid())::text
    and ((select auth.jwt())->'app_metadata'->'blog_admin') = 'true'::jsonb);
create policy images_published_read on storage.objects for select to anon
  using (bucket_id = 'images' and exists (select 1 from public.images i where i.file_path = name or i.small_path = name));

-- 에이전트가 이미지를 넣는 함수. 번호를 바로 돌려주고, 파일은 함수 images가 받아 온다(images.file_path가 차면 끝).
-- p_source: https 주소, 또는 data: 주소(SVG처럼 글자로 된 그림)
create function public.blog_add_image(p_writer text, p_source text) returns uuid
language plpgsql set search_path = public, extensions as $$
declare v uuid;
begin
  if p_source !~ '^(https://|data:image/)' then raise exception 'https 주소나 data:image 주소만 넣을 수 있어요.'; end if;
  insert into images (user_id, source) select author_id, p_source from blog_writers where key = p_writer returning id into v;
  if v is null then raise exception '모르는 글쓴이: %', p_writer; end if;
  perform net.http_post(url => 'https://wdbkbzholdoenplilwni.supabase.co/functions/v1/images', body => jsonb_build_object('id', v), timeout_milliseconds => 30000);
  return v;
end $$;
revoke execute on function public.blog_add_image(text, text) from public, anon, authenticated;
