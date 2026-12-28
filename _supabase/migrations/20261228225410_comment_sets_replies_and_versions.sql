-- 코멘트 판, 글 버전, 코멘트의 답글.
-- 판: 한 사람이 한 글에 단 코멘트 한 벌. 화면의 '호진 #1, #2'는 글과 쓴 사람 안의 만든 순서라 따로 적지 않는다.
-- 버전: 글이 저장될 때 트리거가 남긴다. 같은 사람이 10분 안에 다시 저장하면 한 버전으로 합치고,
-- 코멘트가 달렸거나 공개한 버전은 닫혀서 다음 저장부터 새 버전이 된다.
create table blog.draft_versions (
  id uuid primary key default gen_random_uuid(),
  draft_id uuid not null references blog.drafts(id) on delete cascade,
  revision integer not null,
  title text not null,
  body text not null,
  writer text not null references public.account(key),
  started_at timestamptz not null,
  saved_at timestamptz not null,
  unique (draft_id, revision)
);
comment on table blog.draft_versions is '글의 버전. 한 줄 = 글 하나의 버전 하나. 트리거 keep_version이 채우므로 직접 고치지 않는다';
comment on column blog.draft_versions.id is '버전 번호(uuid)';
comment on column blog.draft_versions.draft_id is '어느 글의 버전인지';
comment on column blog.draft_versions.revision is '이 버전에 담긴 마지막 저장의 drafts.revision. 이 순서가 버전의 순서다';
comment on column blog.draft_versions.title is '그때의 제목';
comment on column blog.draft_versions.body is '그때의 본문(마크다운)';
comment on column blog.draft_versions.writer is '이 버전을 저장한 계정(account.key). 로그인 없이 SQL로 저장했으면 글쓴이';
comment on column blog.draft_versions.started_at is '이 버전이 시작된 때. 여기서 10분까지의 저장을 합친다';
comment on column blog.draft_versions.saved_at is '이 버전이 마지막으로 저장된 때';

create table blog.comment_sets (
  id uuid primary key default gen_random_uuid(),
  draft_id uuid not null references blog.drafts(id) on delete cascade,
  writer text not null default blog.login_writer() references public.account(key),
  created_at timestamptz not null default now()
);
comment on table blog.comment_sets is '코멘트 판. 한 줄 = 한 사람이 글 하나에 만든 코멘트 판 하나';
comment on column blog.comment_sets.id is '판 번호(uuid). 화면의 #1, #2는 글과 쓴 사람 안의 created_at 순서';
comment on column blog.comment_sets.draft_id is '어느 글의 판인지';
comment on column blog.comment_sets.writer is '판을 만든 계정(account.key)';
comment on column blog.comment_sets.created_at is '판을 만든 때';

alter table blog.comments
  add column comment_set_id uuid references blog.comment_sets(id) on delete cascade,
  add column draft_version_id uuid references blog.draft_versions(id) on delete set null,
  add column reply_to uuid references blog.comments(id) on delete cascade;
comment on column blog.comments.comment_set_id is '어느 판의 코멘트인지. 비우고 넣으면 트리거 place_comment가 그 사람의 가장 새 판(없으면 새로 만들어)에 넣고, 답글은 위 코멘트의 판에 넣는다';
comment on column blog.comments.draft_version_id is '남길 때의 글 버전. 트리거 place_comment가 채운다';
comment on column blog.comments.reply_to is '답글이면 그 위의 코멘트. 답글에는 답글을 달지 않는다. 비어 있으면 코멘트나 질문의 답';
alter table blog.publication_comments
  add column reply_to uuid references blog.publication_comments(comment_id) on delete cascade;
comment on column blog.publication_comments.reply_to is '답글이면 그 위의 코멘트(comment_id)';

-- 지금 있는 글이 저마다 버전 1이고, 지금 있는 코멘트는 모두 그 버전에 단 것이다(마지막 저장 뒤에 남긴 것뿐).
insert into blog.draft_versions (draft_id, revision, title, body, writer, started_at, saved_at)
  select id, revision, title, body, writer, coalesce(updated_at, created_at), coalesce(updated_at, created_at) from blog.drafts;
update blog.comments c set draft_version_id = v.id
  from blog.draft_paragraphs p join blog.draft_versions v on v.draft_id = p.draft_id where p.id = c.paragraph_id;
insert into blog.comment_sets (draft_id, writer, created_at)
  select p.draft_id, c.writer, min(c.created_at) from blog.comments c join blog.draft_paragraphs p on p.id = c.paragraph_id group by 1, 2;
update blog.comments c set comment_set_id = s.id
  from blog.draft_paragraphs p join blog.comment_sets s on s.draft_id = p.draft_id where p.id = c.paragraph_id and s.writer = c.writer;
alter table blog.comments alter column comment_set_id set not null;

alter table blog.draft_versions enable row level security;
revoke all on blog.draft_versions from public, anon, authenticated;
grant all on blog.draft_versions to service_role;
grant select on blog.draft_versions to authenticated;
create policy draft_owner_read on blog.draft_versions for select to authenticated
  using (exists (select 1 from blog.drafts d where d.id = draft_versions.draft_id));
alter table blog.comment_sets enable row level security;
revoke all on blog.comment_sets from public, anon, authenticated;
grant all on blog.comment_sets to service_role;
grant select, insert (draft_id) on blog.comment_sets to authenticated;
create policy draft_owner_read on blog.comment_sets for select to authenticated
  using (exists (select 1 from blog.drafts d where d.id = comment_sets.draft_id));
create policy draft_owner_insert on blog.comment_sets for insert to authenticated
  with check (writer = (select blog.login_writer())
    and exists (select 1 from blog.drafts d where d.id = comment_sets.draft_id)
    and ((((select auth.jwt()) -> 'app_metadata') -> 'blog_admin') = 'true'::jsonb or (select public.readable_workspace('editor', 'write')) is not null));
grant insert (reply_to, comment_set_id) on blog.comments to authenticated;

create function blog.keep_version() returns trigger language plpgsql security definer set search_path to '' as $function$
declare
  last blog.draft_versions;
  editor text := case when auth.uid() is null then new.writer else coalesce(blog.login_writer(), new.writer) end;
begin
  if tg_op = 'UPDATE' and (new.title, new.body) is not distinct from (old.title, old.body) then return null; end if;
  select * into last from blog.draft_versions v where v.draft_id = new.id order by v.revision desc limit 1;
  if last.writer = editor and now() < last.started_at + interval '10 minutes'
     and not exists (select 1 from blog.comments c where c.draft_version_id = last.id)
     and not exists (select 1 from blog.publications p where p.draft_id = new.id and p.revision >= last.revision) then
    update blog.draft_versions set revision = new.revision, title = new.title, body = new.body, saved_at = now() where id = last.id;
  else
    insert into blog.draft_versions (draft_id, revision, title, body, writer, started_at, saved_at)
      values (new.id, new.revision, new.title, new.body, editor, now(), now());
  end if;
  return null;
end $function$;
comment on function blog.keep_version() is '글이 저장될 때 버전을 남기거나 하던 버전에 합친다';
create trigger keep_version after insert or update of title, body on blog.drafts for each row execute function blog.keep_version();

create function blog.place_comment() returns trigger language plpgsql security definer set search_path to '' as $function$
declare
  parent blog.comments;
  v_draft uuid;
begin
  if new.reply_to is not null then
    select * into parent from blog.comments c where c.id = new.reply_to;
    if parent.id is null or parent.reply_to is not null then
      raise exception '답글은 코멘트에만 달 수 있어요.' using errcode = '23514';
    end if;
    new.paragraph_id := parent.paragraph_id;
    new.comment_set_id := parent.comment_set_id;
    new.quote := null; new.before_text := ''; new.after_text := '';
  end if;
  select p.draft_id into v_draft from blog.draft_paragraphs p where p.id = new.paragraph_id;
  if v_draft is null then raise exception '없는 문단이에요.' using errcode = '23503'; end if;
  if new.comment_set_id is null then
    select s.id into new.comment_set_id from blog.comment_sets s where s.draft_id = v_draft and s.writer = new.writer order by s.created_at desc, s.id limit 1;
    if new.comment_set_id is null then
      insert into blog.comment_sets (draft_id, writer) values (v_draft, new.writer) returning id into new.comment_set_id;
    end if;
  elsif new.reply_to is null and not exists (select 1 from blog.comment_sets s where s.id = new.comment_set_id and s.draft_id = v_draft and s.writer = new.writer) then
    raise exception '코멘트는 이 글에 만든 제 판에만 달 수 있어요.' using errcode = '23514';
  end if;
  new.draft_version_id := (select v.id from blog.draft_versions v where v.draft_id = v_draft order by v.revision desc limit 1);
  return new;
end $function$;
comment on function blog.place_comment() is '코멘트를 판에 넣고 지금 글 버전을 적는다. 답글이면 위 코멘트와 같은 문단, 같은 판에 둔다';
create trigger place_comment before insert on blog.comments for each row execute function blog.place_comment();

create function blog.move_replies() returns trigger language plpgsql security definer set search_path to '' as $function$
begin
  update blog.comments set paragraph_id = new.paragraph_id where reply_to = new.id;
  return null;
end $function$;
comment on function blog.move_replies() is '코멘트가 다른 문단으로 옮겨 가면 답글도 같이 옮긴다';
create trigger move_replies after update of paragraph_id on blog.comments
  for each row when (new.reply_to is null and new.paragraph_id is distinct from old.paragraph_id) execute function blog.move_replies();
revoke all on function blog.keep_version(), blog.place_comment(), blog.move_replies() from public, anon, authenticated;

-- 지금 있는 두 함수에서 한 곳씩만 고친다. 다른 작업이 먼저 고쳤어도 그 정의 위에 얹는다.
do $do$
declare
  one record;
  def text;
begin
  for one in select * from (values
    -- 규칙 4: 앞뒤 글자가 여덟 자도 안 맞으면 옮기지 않는다. 문구 뒤가 마침표 하나뿐인 코멘트가 상관없는 문단으로 가지 않게.
    ('sync_paragraphs', 'where c.quote is not null and s > 0', 'where c.quote is not null and s >= 8'),
    -- 공개본에 답글이 어느 코멘트의 것인지 같이 싣는다.
    ('set_public', 'content, created_at, writer)' || E'\n    select c.id,', 'content, created_at, writer, reply_to)' || E'\n    select c.id,'),
    ('set_public', 'c.content, c.created_at, c.writer' || E'\n', 'c.content, c.created_at, c.writer, c.reply_to' || E'\n')
  ) t(name, old, new) loop
    select pg_get_functiondef(p.oid) into strict def from pg_proc p where p.pronamespace = 'blog'::regnamespace and p.proname = one.name;
    if array_length(string_to_array(def, one.old), 1) is distinct from 2 then raise exception '%에서 고칠 곳을 찾지 못했어요: %', one.name, one.old; end if;
    execute replace(def, one.old, one.new);
  end loop;
end $do$;
