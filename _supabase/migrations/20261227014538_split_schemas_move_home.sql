-- 표를 기능별 스키마로 나누는 첫 단계: 빈 스키마 다섯 개를 만들고 home 표 세 개를 옮긴다.
-- 옛 이름은 public에 뷰로 남긴다. 새 이름을 읽는 사이트가 운영에 나간 뒤 지운다.
set local lock_timeout = '3s';
create schema home;
create schema tracker;
create schema clipboard;
create schema blog;
create schema purchase;
comment on schema home is '홈: 고정한 카드와 글, 에이전트가 올린 조각';
comment on schema tracker is '기록 잔디';
comment on schema clipboard is '클립보드';
comment on schema blog is '글 관리와 공개 글';
comment on schema purchase is '구매와 물건에 호진 님이 직접 적은 것';

-- 방문자(anon)가 읽는 것은 home과 blog뿐이다
grant usage on schema home, blog to anon, authenticated, service_role;
grant usage on schema tracker, clipboard, purchase to authenticated, service_role;

alter table public.home_pins set schema home;
alter table home.home_pins rename to tile_pins;
alter table public.home_post_pins set schema home;
alter table home.home_post_pins rename to post_pins;
alter table public.home_pieces set schema home;
alter table home.home_pieces rename to pieces;

comment on table home.tile_pins is '홈 맨 앞에 고정한 기능 카드. tile_key는 저장소 admin/home-tiles.js의 key';

-- 함수: 트리거는 번호로 이어져 있어 따라가고, 본문에 적힌 이름만 바꾼다
alter function public.home_piece_check() set schema home;
alter function home.home_piece_check() rename to piece_check;
alter function public.home_scene_check(jsonb, jsonb, text, integer) set schema home;
alter function home.home_scene_check(jsonb, jsonb, text, integer) rename to scene_check;
alter function public.home_scene_words() set schema home;
alter function home.home_scene_words() rename to scene_words;

do $$
begin
  execute replace(pg_get_functiondef('home.piece_check()'::regprocedure), 'public.home_scene_check', 'home.scene_check');
  execute replace(replace(pg_get_functiondef('home.scene_check(jsonb, jsonb, text, integer)'::regprocedure),
    'public.home_scene_check', 'home.scene_check'), 'public.home_scene_words', 'home.scene_words');
end $$;

-- 옛 이름. 부른 사람의 권한으로 읽고 쓴다
create view public.home_pins with (security_invoker = true) as select * from home.tile_pins;
create view public.home_post_pins with (security_invoker = true) as select * from home.post_pins;
create view public.home_pieces with (security_invoker = true) as select * from home.pieces;
revoke all on public.home_pins, public.home_post_pins, public.home_pieces from anon, authenticated;
grant select on public.home_pins, public.home_post_pins, public.home_pieces to anon, authenticated;
grant delete on public.home_pins, public.home_post_pins to authenticated;
grant insert (tile_key) on public.home_pins to authenticated;
grant insert (slug) on public.home_post_pins to authenticated;
grant insert (writer, content, place) on public.home_pieces to authenticated;
grant all on public.home_pins, public.home_post_pins, public.home_pieces to service_role;
comment on view public.home_pins is 'home.tile_pins의 옛 이름. 사이트가 새 이름으로 바뀐 뒤 지운다';
comment on view public.home_post_pins is 'home.post_pins의 옛 이름. 사이트가 새 이름으로 바뀐 뒤 지운다';
comment on view public.home_pieces is 'home.pieces의 옛 이름. 사이트가 새 이름으로 바뀐 뒤 지운다';