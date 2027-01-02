-- 엔티티 상위 칸과 이름 규칙(#495). 빈 Postgres 에서: psql -v ON_ERROR_STOP=1 -f tests/sql/entity-rules.sql
\set ON_ERROR_STOP on
\set owner '11111111-1111-1111-1111-111111111111'
\set other '22222222-2222-2222-2222-222222222222'
begin;
create role anon;
create role authenticated;
create role service_role;
create schema auth;
create schema blog;
grant usage on schema auth, blog, public to authenticated;
create function auth.uid() returns uuid language sql stable as $$ select '11111111-1111-1111-1111-111111111111'::uuid $$;
create function public.workspace_owner(text, text default 'read') returns uuid language sql stable
as $$ select coalesce(nullif(current_setting('test.owner', true), ''), '11111111-1111-1111-1111-111111111111')::uuid $$;
\ir ../../supabase/migrations/20261230063218_blog_entities.sql
\ir ../../supabase/migrations/20261230070000_blog_entity_kind_values.sql
-- 운영에 지금 있는 모양
insert into blog.entities(name, kind, aliases) values ('hojin', 'person', '{이호진}'), ('어벤져스: 인피니티워', 'service', '{}');
\ir ../../supabase/migrations/20270102100000_entity_parent_names.sql

-- 다른 주인의 엔티티 하나
insert into blog.entities(id, owner_id, name, kind) values ('aaaaaaaa-0000-0000-0000-000000000000', :'other', '남의 것', 'service');

create function pg_temp.refused(p_sql text, p_code text) returns void language plpgsql as $$
begin
  begin
    execute p_sql;
  exception when others then
    if sqlstate <> p_code then raise exception '% 는 % 이어야 하는데 % %: %', p_sql, p_code, sqlstate, sqlerrm, p_sql; end if;
    return;
  end;
  raise exception '거절되지 않음: %', p_sql;
end $$;

set local role authenticated;

insert into blog.entities(name, kind, aliases) values ('작업 공간', 'service', '{블로그}'), ('클립보드', 'service', '{}');
update blog.entities set parent_id = (select id from blog.entities where name = '작업 공간') where name = '클립보드';

-- 같은 유형의 같은 이름: 대소문자, 띄어쓰기, 전각만 달라도
select pg_temp.refused($q$insert into blog.entities(name, kind) values ('작업공간', 'service')$q$, '23505');
select pg_temp.refused($q$insert into blog.entities(name, kind) values ('H O J I N', 'person')$q$, '23505');
select pg_temp.refused($q$insert into blog.entities(name, kind) values ('ｈｏｊｉｎ', 'person')$q$, '23505');
-- 별칭이 남의 이름이나 별칭, 이름이 남의 별칭
select pg_temp.refused($q$insert into blog.entities(name, kind, aliases) values ('새것', 'service', '{클립보드}')$q$, '23505');
select pg_temp.refused($q$insert into blog.entities(name, kind, aliases) values ('새것', 'service', '{블 로그}')$q$, '23505');
select pg_temp.refused($q$insert into blog.entities(name, kind) values ('블로그', 'service')$q$, '23505');
select pg_temp.refused($q$update blog.entities set aliases = '{작업공간}' where name = '클립보드'$q$, '23505');
select pg_temp.refused($q$update blog.entities set name = '블로그' where name = '클립보드'$q$, '23505');
-- 유형이 다르면 같은 이름을 쓸 수 있고, 그 뒤 유형을 맞추는 것은 안 된다
insert into blog.entities(name, kind) values ('클립보드', 'technology');
select pg_temp.refused($q$update blog.entities set kind = 'service' where name = '클립보드' and kind = 'technology'$q$, '23505');
-- 못 쓰는 글자
select pg_temp.refused($q$insert into blog.entities(name, kind) values (E'두\n줄', 'service')$q$, '23514');
select pg_temp.refused($q$insert into blog.entities(name, kind) values (E'끝 줄바꿈\n', 'service')$q$, '23514');
select pg_temp.refused($q$insert into blog.entities(name, kind) values ('두  칸', 'service')$q$, '23514');
select pg_temp.refused($q$insert into blog.entities(name, kind) values (E'두 \u00a0칸', 'service')$q$, '23514');
select pg_temp.refused($q$insert into blog.entities(name, kind) values ('[괄호', 'service')$q$, '23514');
select pg_temp.refused($q$insert into blog.entities(name, kind) values ('괄호]', 'service')$q$, '23514');
select pg_temp.refused($q$insert into blog.entities(name, kind) values ('［전각］', 'service')$q$, '23514');
select pg_temp.refused($q$insert into blog.entities(name, kind, aliases) values ('별칭 시험', 'service', '{"a  b"}')$q$, '23514');
select pg_temp.refused($q$insert into blog.entities(name, kind, aliases) values ('별칭 시험', 'service', '{"[a]"}')$q$, '23514');
-- 앞뒤 공백은 지금처럼 잘라 낸다. 괄호 ( )는 된다
insert into blog.entities(name, kind) values ('  자바 (언어) n r v f u  ', 'technology');
-- 자기 자신, 순환, 남의 것은 상위가 못 된다
select pg_temp.refused($q$update blog.entities set parent_id = id where name = '클립보드' and kind = 'service'$q$, '23514');
select pg_temp.refused($q$update blog.entities set parent_id = (select id from blog.entities where name = '클립보드' and kind = 'service') where name = '작업 공간'$q$, '23514');
select pg_temp.refused($q$update blog.entities set parent_id = 'aaaaaaaa-0000-0000-0000-000000000000' where name = '작업 공간'$q$, '23503');

-- 이름을 바꾸면 옛 이름이 별칭에 남는다. 띄어쓰기만 바꾸면 남지 않는다
update blog.entities set name = '작업실' where name = '작업 공간';
do $$ begin
  assert (select aliases from blog.entities where name = '작업실') = array['블로그', '작업 공간'];
end $$;
-- 별칭을 새 이름으로 올리면 자리를 바꾼다
update blog.entities set name = '블로그' where name = '작업실';
do $$ begin
  assert (select aliases from blog.entities where name = '블로그') = array['작업 공간', '작업실'];
end $$;
update blog.entities set name = '클립 보드' where name = '클립보드' and kind = 'service';
do $$ begin
  assert (select aliases from blog.entities where name = '클립 보드') = '{}';
end $$;

-- 보관한 것의 이름은 다시 쓸 수 있고, 그 뒤에 보관을 풀 수는 없다
update blog.entities set archived_at = now() where name = '클립 보드';
insert into blog.entities(name, kind) values ('클립보드', 'service');
select pg_temp.refused($q$update blog.entities set archived_at = null where name = '클립 보드'$q$, '23505');
-- 설명만 고치는 것은 된다
update blog.entities set description = '설명' where name = 'hojin';
reset role;
rollback;
\echo ok
