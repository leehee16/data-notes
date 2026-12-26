-- 홈 맨 윗줄에 고정한 글. 기능 카드 고정(home_pins)과는 가리키는 것이 달라 따로 둔다.
-- slug는 공개 주소 /notes/<slug>/의 이름이다. 저장소 글과 글 관리에서 공개한 글이 함께 쓴다.
-- 글을 내려도 줄은 남고, 다시 공개하면 다시 고정된 채로 보인다. 어느 글이 공개인지는 홈이 글 목록으로 정한다.
create table public.home_post_pins (
 slug text primary key check (char_length(slug) between 1 and 200),
 pinned_at timestamptz not null default now()
);
alter table public.home_post_pins enable row level security;
revoke all on public.home_post_pins from public, anon, authenticated;
grant select on public.home_post_pins to anon, authenticated;
grant insert(slug), delete on public.home_post_pins to authenticated;
create policy home_post_pins_read on public.home_post_pins for select to anon, authenticated using (true);
create policy home_post_pins_admin_insert on public.home_post_pins for insert to authenticated
 with check (((select auth.jwt())->'app_metadata'->'blog_admin')='true'::jsonb);
create policy home_post_pins_admin_delete on public.home_post_pins for delete to authenticated
 using (((select auth.jwt())->'app_metadata'->'blog_admin')='true'::jsonb);
comment on table public.home_post_pins is '홈 맨 윗줄에 고정한 글. slug는 공개 주소 /notes/<slug>/의 이름';
