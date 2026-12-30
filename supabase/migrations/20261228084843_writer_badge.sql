-- 사용자마다 이름 앞에 붙는 배지. 값은 그림 이름(app/design/badges.js). 빈칸이면 이름만 보인다.
alter table public.blog_writers add column badge text;
comment on column public.blog_writers.badge is '이름 앞에 붙는 배지 그림의 이름(app/design/badges.js). 빈칸이면 이름만 보인다';
grant select (badge) on public.blog_writers to anon, authenticated;
create or replace view blog.writers with (security_invoker = true) as select key, name, badge from public.blog_writers;
update public.blog_writers set badge = 'toby' where key = 'hojin';
update public.blog_writers set badge = 'wave' where key = 'claude';
notify pgrst, 'reload schema';
