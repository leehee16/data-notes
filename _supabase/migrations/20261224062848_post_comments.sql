-- 글에 글쓴이를 적고, 글의 각 위치에 코멘트와 답을 남기는 구조.
--   blog_writers: 글을 쓰는 사람이나 에이전트. 새 에이전트는 한 줄을 더하면 된다.
--   blog_draft_paragraphs: 글 속 문단. 글이 저장될 때마다 트리거가 다시 맞춘다(화면은 읽기만).
--   blog_comments: 한 자리에 남긴 코멘트 하나. 질문 칸(```ask 이름) 문단에 남긴 것은 그 질문의 답이다.
--   blog_write_draft: 에이전트가 글을 쓰는 함수. 로그인한 화면에서는 부를 수 없다.
begin;
create extension if not exists pg_trgm with schema extensions;

create table public.blog_writers (
  key text primary key,
  name text not null,
  author_id uuid not null references auth.users(id) on delete cascade  -- 이 글쓴이의 글이 들어갈 계정
);
alter table public.blog_writers enable row level security;
revoke all on public.blog_writers from public, anon, authenticated;
grant select on public.blog_writers to authenticated;
create policy owner_admin_read on public.blog_writers for select to authenticated
using (author_id = (select auth.uid()) and (select auth.jwt())->'app_metadata'->'blog_admin' = 'true'::jsonb);
insert into public.blog_writers (key, name, author_id)
select w.key, w.name, u.id from auth.users u, (values ('hojin', '호진'), ('claude', 'Claude')) w(key, name)
where u.raw_app_meta_data->'blog_admin' = 'true'::jsonb;

-- 처음 쓴 쪽. 나중에 다른 쪽이 고쳐도 바뀌지 않는다.
alter table public.blog_drafts add column writer text not null default 'hojin' references public.blog_writers(key);

create table public.blog_draft_paragraphs (
  id uuid primary key default gen_random_uuid(),
  draft_id uuid not null references public.blog_drafts(id) on delete cascade,
  position integer,        -- 글에서 몇 번째. 비어 있으면 지금 글에 없는 문단
  content text not null
);
create index blog_draft_paragraphs_draft_idx on public.blog_draft_paragraphs (draft_id, position);
alter table public.blog_draft_paragraphs enable row level security;
revoke all on public.blog_draft_paragraphs from public, anon, authenticated;
grant select on public.blog_draft_paragraphs to authenticated;
-- 글을 볼 수 있으면(blog_drafts의 권한 규칙) 문단과 코멘트도 볼 수 있다.
create policy draft_owner_read on public.blog_draft_paragraphs for select to authenticated
using (exists (select 1 from public.blog_drafts d where d.id = draft_id));

create table public.blog_comments (
  id uuid primary key default gen_random_uuid(),
  paragraph_id uuid not null references public.blog_draft_paragraphs(id) on delete cascade,
  quote text check (quote <> ''),        -- 고른 문구. 비어 있으면 문단 전체나 질문의 답. 글이 바뀌어도 처음 고른 그대로 둔다
  before_text text not null default '',  -- 고른 문구 바로 앞 글자(최대 32자). 문구가 글에 있는 동안 저장할 때마다 새로 적는다
  after_text text not null default '',   -- 바로 뒤 글자(최대 32자)
  content text not null check (btrim(content) <> ''),
  created_at timestamptz not null default now()
);
create index blog_comments_paragraph_idx on public.blog_comments (paragraph_id);
create index blog_comments_created_idx on public.blog_comments (created_at desc, id);
alter table public.blog_comments enable row level security;
revoke all on public.blog_comments from public, anon, authenticated;
grant select, insert (paragraph_id, quote, before_text, after_text, content) on public.blog_comments to authenticated;
create policy draft_owner_read on public.blog_comments for select to authenticated
using (exists (select 1 from public.blog_draft_paragraphs p where p.id = paragraph_id));
create policy draft_owner_insert on public.blog_comments for insert to authenticated
with check (exists (select 1 from public.blog_draft_paragraphs p where p.id = paragraph_id));

-- 글을 문단으로 나누는 규칙(한곳에만): 코드 상자 밖의 빈 줄에서 나누고, 제목 줄은 혼자 한 문단.
create function public.blog_split_paragraphs(p_body text)
returns table(n integer, content text) language plpgsql immutable set search_path = '' as $$
declare line text; buf text := ''; fence text; blank boolean := false; mark text;
begin
  n := 0;
  foreach line in array string_to_array(replace(p_body, E'\r\n', E'\n'), E'\n') loop
    mark := substring(line from '^ {0,3}(```|~~~)');
    if fence is null and line ~ '^\s*$' then blank := true; continue; end if;
    if buf <> '' and fence is null and ((blank and line !~ '^(\s{2,}|\t)') or line ~ '^#{1,6}\s' or buf ~ '^#{1,6}\s[^\n]*$') then
      n := n + 1; content := buf; return next; buf := ''; blank := false;
    end if;
    buf := case when buf = '' then line when blank and fence is null then buf || E'\n\n' || line else buf || E'\n' || line end;
    blank := false;
    if mark is not null then
      if fence is null then fence := mark; elsif fence = mark then fence := null; end if;
    end if;
  end loop;
  if btrim(buf, E' \n') <> '' then n := n + 1; content := buf; return next; end if;
end $$;


-- 글 속 칸의 이름. ```ask 표본 → 'ask 표본'. 이름 없는 코드 상자는 null.
create function public.blog_block_name(p_content text) returns text language sql immutable set search_path = '' as $$
  select substring(p_content from '^```(ask +\S+)')
$$;

-- 화면에 보이는 글자. 고른 문구는 화면에서 끌어온 글자라, 마크다운 기호와 걸어 둔 주소를 뺀 글과 견준다.
create function public.blog_plain(p_content text) returns text language sql immutable set search_path = '' as $$
  select regexp_replace(regexp_replace(regexp_replace(regexp_replace(p_content,
    '\[([^][]*)\]\([^()\s]*\)', '\1', 'g'), '(\*\*|~~|`)', '', 'g'),
    '\*(\S|\S[^*\n]*\S)\*', '\1', 'g'), '^(#{1,6}|>|[-*+]|\d+\.)\s+', '', 'gn')
$$;

-- 문구가 글자 몇 번째에 있는지. 여럿이면 앞뒤 글자가 가장 길게 맞는 곳, 없으면 0.
create function public.blog_quote_position(p_plain text, p_quote text, p_before text, p_after text)
returns integer language plpgsql immutable set search_path = '' as $$
declare pos integer := 0; step integer; best integer := 0; best_score integer := -1; score integer; head text; tail text;
begin
  loop
    step := strpos(substr(p_plain, pos + 1), p_quote);
    exit when step = 0;
    pos := pos + step;
    head := left(p_plain, pos - 1); tail := substr(p_plain, pos + length(p_quote));
    score := coalesce((select max(k) from generate_series(1, length(p_before)) k where right(head, k) = right(p_before, k)), 0)
           + coalesce((select max(k) from generate_series(1, length(p_after)) k where left(tail, k) = left(p_after, k)), 0);
    if score > best_score then best := pos; best_score := score; end if;
  end loop;
  return best;
end $$;

-- 앞뒤 글자가 문단에 얼마나 남아 있는지(문구 가까운 쪽부터 센 글자 수). 8자보다 짧게 맞은 것은 우연으로 본다.
-- 문단 맨 앞이나 맨 끝이라 앞뒤 글자가 원래 8자보다 짧으면, 문단의 맨 앞이나 맨 끝에 그대로 있을 때만 센다.
create function public.blog_context_score(p_content text, p_before text, p_after text) returns integer language sql immutable set search_path = '' as $$
  select case when length(p_before) between 1 and 7 then case when starts_with(p_content, p_before) then length(p_before) else 0 end
              else coalesce((select max(k) from generate_series(8, length(p_before)) k where strpos(p_content, right(p_before, k)) > 0), 0) end
       + case when length(p_after) between 1 and 7 then case when right(p_content, length(p_after)) = p_after then length(p_after) else 0 end
              else coalesce((select max(k) from generate_series(8, length(p_after)) k where strpos(p_content, left(p_after, k)) > 0), 0) end
$$;

-- 글이 저장될 때마다 문단을 다시 맞춘다. 문단 id는 아래 순서로 이어받는다.
create function public.blog_sync_paragraphs() returns trigger
language plpgsql security definer set search_path = public, extensions, pg_temp set client_min_messages = warning as $$
declare r record;
begin
  if tg_op = 'UPDATE' and new.body is not distinct from old.body then return new; end if;
  create temp table if not exists blog_new(n int, content text, pid uuid) on commit drop;
  truncate pg_temp.blog_new;
  insert into pg_temp.blog_new select s.n, s.content from blog_split_paragraphs(new.body) s;

  -- 규칙 0. 이름이 있는 칸(```ask 이름)은 이름이 같으면 같은 칸. 질문을 통째로 바꾸거나 옮겨도 답이 따라간다.
  update pg_temp.blog_new t set pid = o.id
  from (select id, blog_block_name(content) name, row_number() over (partition by blog_block_name(content) order by position nulls last, id) k
        from blog_draft_paragraphs where draft_id = new.id) o,
       (select n, blog_block_name(content) name, row_number() over (partition by blog_block_name(content) order by n) k from pg_temp.blog_new) w
  where t.n = w.n and o.name = w.name and o.k = w.k;

  -- 규칙 1. 글자가 똑같은 문단은 같은 문단(같은 글이 여럿이면 나온 순서대로). 지워졌다 돌아온 문단도 포함.
  update pg_temp.blog_new t set pid = o.id
  from (select id, content, row_number() over (partition by content order by position nulls last, id) k
        from blog_draft_paragraphs where draft_id = new.id) o,
       (select n, content, row_number() over (partition by content order by n) k from pg_temp.blog_new) w
  where t.n = w.n and t.pid is null and o.content = w.content and o.k = w.k
    and not exists (select 1 from pg_temp.blog_new x where x.pid = o.id);

  -- 규칙 2. 남은 것끼리는 가장 비슷한 것부터 짝짓는다. 0.3보다 덜 비슷하면 다른 문단이다.
  for r in select w.n, o.id, similarity(o.content, w.content) s
           from pg_temp.blog_new w, blog_draft_paragraphs o
           where w.pid is null and blog_block_name(w.content) is null and blog_block_name(o.content) is null and o.draft_id = new.id and o.position is not null
             and not exists (select 1 from pg_temp.blog_new x where x.pid = o.id)
             and similarity(o.content, w.content) >= 0.3
           order by s desc, abs(o.position - w.n), w.n loop
    if exists (select 1 from pg_temp.blog_new where n = r.n and pid is null) and not exists (select 1 from pg_temp.blog_new where pid = r.id) then
      update pg_temp.blog_new set pid = r.id where n = r.n;
    end if;
  end loop;

  update blog_draft_paragraphs p set position = null
   where draft_id = new.id and position is not null and not exists (select 1 from pg_temp.blog_new where pid = p.id);
  update blog_draft_paragraphs p set position = w.n, content = w.content from pg_temp.blog_new w
   where p.id = w.pid and (p.position, p.content) is distinct from (w.n, w.content);
  insert into blog_draft_paragraphs(draft_id, position, content) select new.id, n, content from pg_temp.blog_new where pid is null;

  -- 규칙 3. 고른 문구가 제 문단에 없고 다른 문단 딱 한 곳에만 있으면 그 문단으로 옮긴다.
  update blog_comments c set paragraph_id = f.id
  from (select c.id cid, (array_agg(p.id))[1] id
        from blog_comments c
        join blog_draft_paragraphs h on h.id = c.paragraph_id and h.draft_id = new.id
        join blog_draft_paragraphs p on p.draft_id = new.id and p.position is not null and strpos(blog_plain(p.content), c.quote) > 0
        where c.quote is not null and (h.position is null or strpos(blog_plain(h.content), c.quote) = 0)
        group by c.id having count(*) = 1) f
  where c.id = f.cid;

  -- 규칙 4. 고른 문구가 글 어디에도 없으면 앞뒤 글자가 가장 많이 남은 문단으로 간다. 지금 문단과 같으면 그대로 둔다.
  update blog_comments c set paragraph_id = f.id
  from (select distinct on (c.id) c.id cid, p.id
        from blog_comments c
        join blog_draft_paragraphs h on h.id = c.paragraph_id and h.draft_id = new.id
        join blog_draft_paragraphs p on p.draft_id = new.id and p.position is not null
        cross join lateral blog_context_score(blog_plain(p.content), c.before_text, c.after_text) s
        where c.quote is not null and s > 0
          and not exists (select 1 from blog_draft_paragraphs x where x.draft_id = new.id and x.position is not null and strpos(blog_plain(x.content), c.quote) > 0)
        order by c.id, s desc, (p.id = h.id) desc, abs(p.position - h.position), p.position) f
  where c.id = f.cid and c.paragraph_id <> f.id;

  -- 문구가 제자리에 있으면 앞뒤 글자를 지금 글로 새로 적는다. 같은 문구가 여럿이면 앞뒤 글자가 가장 맞는 곳.
  update blog_comments c set before_text = right(left(f.plain, f.pos - 1), 32), after_text = substr(f.plain, f.pos + length(c.quote), 32)
  from (select c.id, t.plain, blog_quote_position(t.plain, c.quote, c.before_text, c.after_text) pos
        from blog_comments c join blog_draft_paragraphs p on p.id = c.paragraph_id
        cross join lateral (select blog_plain(p.content) plain) t
        where p.draft_id = new.id and p.position is not null and c.quote is not null) f
  where c.id = f.id and f.pos > 0;

  -- 규칙 5. 코멘트가 없는 지워진 문단은 버린다. 코멘트가 있으면 문단 글과 함께 남긴다.
  delete from blog_draft_paragraphs p where draft_id = new.id and position is null
    and not exists (select 1 from blog_comments where paragraph_id = p.id);
  return new;
end $$;
create trigger blog_sync_paragraphs after insert or update of body on public.blog_drafts
for each row execute function public.blog_sync_paragraphs();

-- 에이전트가 글을 쓰는 함수. 글쓴이와 p_key가 같으면 같은 글이라, 같은 일을 두 번 돌려도 글이 하나만 생긴다.
-- 고칠 때는 읽은 글의 revision을 함께 넣는다. 그 사이에 글이 바뀌었으면 덮어쓰지 않고 멈춘다.
create function public.blog_write_draft(p_writer text, p_key text, p_title text, p_category text, p_body text,
  p_topics text[] default '{}', p_revision integer default null)
returns table(id uuid, revision integer) language plpgsql set search_path = public, extensions as $$
declare v uuid := uuid_generate_v5(uuid_ns_url(), 'hojinlee.com/notes/' || p_writer || '/' || p_key); d blog_drafts;
begin
  if p_revision is null then
    insert into blog_drafts(id, author_id, writer, title, category, body, topics)
      select v, w.author_id, w.key, p_title, p_category, p_body, p_topics from blog_writers w where w.key = p_writer
      on conflict do nothing;
    select * into d from blog_drafts x where x.id = v;
    if not found then raise exception '모르는 글쓴이: %', p_writer; end if;
    if (d.title, d.category, d.body, d.topics) is distinct from (p_title, p_category, p_body, p_topics) then
      raise exception '이미 있는 글이에요. 지금 revision(%)을 넣어 고쳐 주세요.', d.revision;
    end if;
  else
    update blog_drafts x set title = p_title, category = p_category, body = p_body, topics = p_topics
     where x.id = v and x.revision = p_revision;
    if not found then raise exception '그 사이에 글이 바뀌었어요. 다시 읽고 고쳐 주세요.'; end if;
  end if;
  return query select x.id, x.revision from blog_drafts x where x.id = v;
end $$;

revoke execute on function public.blog_split_paragraphs(text), public.blog_block_name(text), public.blog_plain(text),
  public.blog_quote_position(text, text, text, text), public.blog_context_score(text, text, text), public.blog_sync_paragraphs(),
  public.blog_write_draft(text, text, text, text, text, text[], integer) from public, anon, authenticated;

-- 이미 있는 글도 문단으로 나눠 둔다. 글 자체는 바꾸지 않는다.
insert into public.blog_draft_paragraphs (draft_id, position, content)
select d.id, s.n, s.content from public.blog_drafts d cross join lateral public.blog_split_paragraphs(d.body) s;
commit;
