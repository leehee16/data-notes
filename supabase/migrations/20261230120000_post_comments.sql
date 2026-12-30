-- 글 전체 코멘트: 코멘트는 모두 어느 글의 것인지(draft_id) 갖고, 문단(paragraph_id)은 비울 수 있다. 비어 있으면 글 전체에 남긴 것이다.
-- 공개(set_public)는 문단을 거쳐 코멘트를 읽으므로 글 전체 코멘트는 나가지 않는다.
set local lock_timeout = '5s';

alter table blog.comments add column draft_id uuid;
update blog.comments c set draft_id = p.draft_id from blog.draft_paragraphs p where p.id = c.paragraph_id;
alter table blog.comments
  alter column draft_id set not null,
  alter column paragraph_id drop not null,
  add constraint comments_draft_id_fkey foreign key (draft_id) references blog.drafts(id) on delete cascade;
create index comments_draft on blog.comments (draft_id);
comment on column blog.comments.draft_id is '코멘트를 남긴 글';
comment on column blog.comments.paragraph_id is '코멘트를 남긴 문단. 비어 있으면 글 전체에 남긴 코멘트';
grant insert (draft_id) on blog.comments to authenticated;

-- 문단에 남기면 글은 문단에서 정하고, 글 전체면 적은 글을 쓴다. 답글은 위 코멘트를 따른다.
create or replace function blog.place_comment() returns trigger
language plpgsql security definer set search_path = '' as $$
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
    new.draft_id := parent.draft_id;
    new.comment_set_id := parent.comment_set_id;
    new.quote := null; new.before_text := ''; new.after_text := '';
  end if;
  if new.paragraph_id is not null then
    select p.draft_id into v_draft from blog.draft_paragraphs p where p.id = new.paragraph_id;
    if v_draft is null then raise exception '없는 문단이에요.' using errcode = '23503'; end if;
  else
    select d.id into v_draft from blog.drafts d where d.id = new.draft_id;
    if v_draft is null then raise exception '없는 글이에요.' using errcode = '23503'; end if;
    new.quote := null; new.before_text := ''; new.after_text := '';
  end if;
  new.draft_id := v_draft;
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
end $$;

-- 볼 수 있는 글의 코멘트만 읽고 쓴다(전에는 문단을 거쳤다).
alter policy draft_owner_read on blog.comments
  using (exists (select 1 from blog.drafts d where d.id = comments.draft_id));
alter policy draft_owner_insert on blog.comments
  with check (exists (select 1 from blog.drafts d where d.id = comments.draft_id)
    and (((select auth.jwt()) -> 'app_metadata' -> 'blog_admin') = 'true'::jsonb
      or (select public.readable_workspace('editor', 'write')) is not null));
alter policy visible_comment on account_inbox.notifications
  using (kind in ('comment.created','comment.reopened') and exists (
    select 1 from blog.comments c join blog.drafts d on d.id = c.draft_id
    where c.id = source_id and d.writer = recipient and d.trashed_at is null
      and d.author_id = (select public.workspace_owner('editor','read'))));

create or replace function blog.notify_comment_thread() returns trigger
language plpgsql security definer set search_path = '' as $$
declare recipient text; destination uuid;
begin
  if new.reply_to is not null then return null; end if;
  select d.writer,a.login_id into recipient,destination
    from blog.drafts d join public.account a on a.key=d.writer
   where d.id=new.draft_id and d.trashed_at is null and d.writer<>new.writer
     and not exists (select 1 from blog.draft_paragraphs p where p.id=new.paragraph_id and p.content ~ '^```ask +\S');
  if not found then return null; end if;
  if tg_op='INSERT' then
    perform account_inbox.publish(recipient,new.writer,'comment.created',new.id,new.id::text);
  elsif new.resolved_at is null and old.resolved_at is not null and new.reopened_by<>recipient then
    perform account_inbox.publish(recipient,new.reopened_by,'comment.reopened',new.id,new.reopen_id::text);
  elsif destination is not null then
    -- 본인이 처리해도 다른 탭의 미해결 목록은 다시 읽는다.
    perform realtime.send('{}'::jsonb,'changed','inbox:'||destination::text,true);
  end if;
  return null;
end $$;

create or replace function blog.list_pending_comments(p_limit integer default 30,
    p_before timestamptz default null, p_id uuid default null)
returns table(id uuid, draft_id uuid, title text, writer text, content text, created_at timestamptz, thread_revision integer)
language sql stable security invoker set search_path = '' as $$
  select c.id,d.id,d.title,c.writer,c.content,c.created_at,c.thread_revision
    from blog.comments c join blog.drafts d on d.id=c.draft_id
   where d.author_id=(select public.workspace_owner('editor','read')) and d.writer=(select blog.login_writer())
     and d.trashed_at is null and c.writer<>d.writer and c.reply_to is null and c.resolved_at is null
     and not exists (select 1 from blog.draft_paragraphs p where p.id=c.paragraph_id and p.content ~ '^```ask +\S')
     and ((p_before is null and p_id is null) or (c.created_at,c.id)<(p_before,p_id))
   order by c.created_at desc,c.id desc limit greatest(1,least(100,p_limit))
$$;

create or replace function blog.set_comment_resolved(p_comment uuid, p_resolved boolean, p_revision integer)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor text := blog.login_writer();
  root blog.comments;
begin
  select c.* into root from blog.comments c join blog.drafts d on d.id=c.draft_id
   where auth.uid() is not null and d.author_id=public.workspace_owner('editor','write')
     and d.trashed_at is null and c.id=p_comment and c.reply_to is null and c.writer<>d.writer
     and not exists (select 1 from blog.draft_paragraphs p where p.id=c.paragraph_id and p.content ~ '^```ask +\S')
     and (actor=d.writer or (not p_resolved and actor=c.writer))
   for update of c for share of d;
  if not found or p_resolved is null or p_revision is null then
    raise exception '처리할 수 없는 코멘트입니다.' using errcode='42501';
  end if;
  if (root.resolved_at is not null) <> p_resolved then
    if root.thread_revision <> p_revision then
      raise exception '처리 상태가 바뀌었습니다.' using errcode='40001';
    end if;
    update blog.comments set thread_revision=thread_revision+1,
      resolved_at=case when p_resolved then now() end,
      resolved_by=case when p_resolved then actor end,
      reopened_at=case when p_resolved then reopened_at else now() end,
      reopened_by=case when p_resolved then reopened_by else actor end,
      reopen_id=case when p_resolved then reopen_id else gen_random_uuid() end
    where id=p_comment returning * into root;
  end if;
  return jsonb_build_object('id',root.id,'resolved_at',root.resolved_at,'thread_revision',root.thread_revision);
end $$;
