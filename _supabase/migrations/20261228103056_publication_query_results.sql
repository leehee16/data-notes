-- 글에 넣는 데이터(```data 상자). 쓰는 글에는 쿼리를, 공개한 글에는 공개할 때의 결과를 둔다.
--   쿼리는 hojin-dw의 함수 run-query가 주인 로그인으로만 실행한다. 여기서는 실행하지 않는다.
--   draft_paragraphs.saved_by: 문단의 글자를 마지막으로 저장한 계정. 주인이 저장하지 않은 쿼리는 화면이 저절로 실행하지 않는다.
--   publication_query_results: 공개한 글에 든 쿼리 하나의 결과. 방문자는 결과만 읽고 쿼리는 읽지 못한다.
--   publications.paragraphs에는 쿼리를 뺀 문단이 들어간다.
alter table blog.draft_paragraphs add column saved_by uuid;
comment on column blog.draft_paragraphs.saved_by is '이 글자를 마지막으로 저장한 계정. 에이전트가 SQL로 쓴 문단은 비어 있음';

create function blog.mark_paragraph_saver() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.saved_by := case when tg_op = 'INSERT' or new.content is distinct from old.content then auth.uid() else old.saved_by end;
  return new;
end $$;
revoke execute on function blog.mark_paragraph_saver() from public, anon, authenticated;
create trigger mark_paragraph_saver before insert or update on blog.draft_paragraphs
for each row execute function blog.mark_paragraph_saver();

-- 문단 하나 → 쿼리와, 쿼리를 뺀 문단. ```data 상자로 시작하지 않으면 query는 비어 있고 shown은 문단 그대로다.
-- 화면의 blocks.js dataQuery와 같은 규칙이다.
create function blog.split_query(p_content text, out query text, out shown text)
language plpgsql immutable set search_path = '' as $$
declare lines text[] := string_to_array(rtrim(replace(p_content, E'\r\n', E'\n'), E' \t\n'), E'\n'); mark text; line text; last integer;
begin
  shown := p_content;
  mark := substring(lines[1] from '^ {0,3}(`{3,}|~{3,})[ \t]*data(?:[ \t]|$)');
  if mark is null then return; end if;
  last := cardinality(lines) + 1; -- 닫지 않은 상자는 끝까지 쿼리다
  for i in 2..cardinality(lines) loop
    line := btrim(lines[i], E' \t');
    if length(line) >= length(mark) and btrim(line, left(mark, 1)) = '' then last := i; exit; end if;
  end loop;
  if last < cardinality(lines) then return; end if; -- 상자 밖에 다른 글이 붙어 있으면 보통 코드로 보인다
  query := btrim(array_to_string(lines[2:last - 1], E'\n'), E' \t\n');
  shown := lines[1] || E'\n' || mark;
end $$;

revoke execute on function blog.split_query(text) from public, anon;
grant execute on function blog.split_query(text) to authenticated;

create table blog.publication_query_results (
  draft_id uuid not null references blog.publications(draft_id) on delete cascade,
  n integer not null,
  query text not null,
  columns text[] not null,
  rows jsonb not null,
  fetched_at timestamptz not null,
  primary key (draft_id, n)
);
comment on table blog.publication_query_results is '한 줄 = 공개한 글에 든 쿼리 하나의 결과. 공개할 때의 값이고, 다시 공개해야 바뀐다';
comment on column blog.publication_query_results.draft_id is '공개한 글';
comment on column blog.publication_query_results.n is '글에서 몇 번째 문단인지. publication_comments.n과 같은 순서';
comment on column blog.publication_query_results.query is '이 결과를 낸 쿼리. 방문자는 읽지 못한다';
comment on column blog.publication_query_results.columns is '결과의 칸 이름, 왼쪽부터';
comment on column blog.publication_query_results.rows is '결과의 줄. 줄마다 columns와 같은 순서의 값';
comment on column blog.publication_query_results.fetched_at is '쿼리를 실행한 때';
alter table blog.publication_query_results enable row level security;
revoke all on blog.publication_query_results from public, anon, authenticated;
grant select on blog.publication_query_results to authenticated;
grant select (draft_id, n, columns, rows) on blog.publication_query_results to anon;
create policy published_read on blog.publication_query_results for select to anon, authenticated
using (exists (select 1 from blog.publications p where p.draft_id = publication_query_results.draft_id));

-- 어느 길로 공개하든 쿼리는 공개본에 담지 않고, 앞서 저장한 결과는 비운다. 결과는 set_public_with_results가 새로 담는다.
create function blog.take_out_queries() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.paragraphs := coalesce((select array_agg(s.shown order by p.n) from unnest(new.paragraphs) with ordinality p(content, n) cross join lateral blog.split_query(p.content) s), '{}');
  delete from blog.publication_query_results where draft_id = new.draft_id;
  return new;
end $$;
revoke execute on function blog.take_out_queries() from public, anon, authenticated;
create trigger take_out_queries before insert or update of paragraphs on blog.publications
for each row execute function blog.take_out_queries();

-- 데이터가 든 글의 공개. 주인만 되는지와 그 사이에 글이 바뀌었는지는 set_public이 확인한다.
-- p_results: [{n, query, columns, rows, fetched_at}]. 글에 든 쿼리마다 하나씩 있어야 하고, 하나라도 없으면 공개하지 않는다.
create function blog.set_public_with_results(p_draft uuid, p_revision integer, p_show text, p_results jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform blog.set_public(p_draft, p_revision, p_show);
  if p_show = 'private' then return; end if;
  insert into blog.publication_query_results (draft_id, n, query, columns, rows, fetched_at)
  select p_draft, g.n, s.query, (select array_agg(c.name order by c.i) from jsonb_array_elements_text(r.value->'columns') with ordinality c(name, i)),
    r.value->'rows', (r.value->>'fetched_at')::timestamptz
  from (select row_number() over (order by position) as n, content from blog.draft_paragraphs where draft_id = p_draft and position is not null) g
  cross join lateral blog.split_query(g.content) s
  left join jsonb_array_elements(p_results) r on (r.value->>'n')::integer = g.n and r.value->>'query' = s.query
  where s.query is not null;
end $$;
revoke execute on function blog.set_public_with_results(uuid, integer, text, jsonb) from public, anon;
grant execute on function blog.set_public_with_results(uuid, integer, text, jsonb) to authenticated;

-- '바뀜': 공개본에는 쿼리가 없으므로 쿼리를 뺀 문단끼리 견주고, 쿼리는 결과 옆에 적어 둔 것과 견준다.
create or replace function blog.changed_publications() returns table(draft_id uuid)
language sql stable set search_path = public, pg_temp as $$
  select p.draft_id
  from blog.publications p
  join blog.drafts d on d.id = p.draft_id
  cross join lateral (
    select coalesce(array_agg(s.shown order by g.n), '{}') as shown, array_agg(g.n || ' ' || s.query order by g.n) filter (where s.query is not null) as queries
    from (select row_number() over (order by position) as n, content from blog.draft_paragraphs where draft_paragraphs.draft_id = d.id and position is not null) g
    cross join lateral blog.split_query(g.content) s) now
  where (p.title, p.category_id, p.cover_image_id) is distinct from (d.title, d.category_id, d.cover_image_id)
    or p.paragraphs is distinct from now.shown
    or now.queries is distinct from (select array_agg(r.n || ' ' || r.query order by r.n) from blog.publication_query_results r where r.draft_id = p.draft_id)
    -- 지금 글에 없는 문단의 코멘트는 나갈 자리가 없어 세지 않는다.
    or p.comments_public and (
      select array_agg(c.id order by c.id) from blog.comments c join blog.draft_paragraphs g on g.id = c.paragraph_id
      where g.draft_id = d.id and g.position is not null
    ) is distinct from (
      select array_agg(o.comment_id order by o.comment_id) from blog.publication_comments o where o.draft_id = p.draft_id)
$$;
