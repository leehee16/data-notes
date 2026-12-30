-- 기존 코멘트는 미해결로 남긴다. 과거 이벤트는 발행하지 않는다.
alter table blog.comments
  add column resolved_at timestamptz,
  add column resolved_by text,
  add column reopened_at timestamptz,
  add column reopened_by text,
  add column thread_revision integer not null default 0,
  add column reopen_id uuid;
create index pending_comment_threads on blog.comments(created_at desc, id desc)
  where reply_to is null and resolved_at is null;

create function blog.list_pending_comments(p_limit integer default 30,
    p_before timestamptz default null, p_id uuid default null)
returns table(id uuid, draft_id uuid, title text, writer text, content text, created_at timestamptz, thread_revision integer)
language sql stable security invoker set search_path = '' as $$
  select c.id,d.id,d.title,c.writer,c.content,c.created_at,c.thread_revision
    from blog.comments c join blog.draft_paragraphs p on p.id=c.paragraph_id
    join blog.drafts d on d.id=p.draft_id
   where d.author_id=(select public.workspace_owner('editor','read')) and d.writer=(select blog.login_writer())
     and d.trashed_at is null and c.writer<>d.writer and c.reply_to is null and c.resolved_at is null
     and p.content !~ '^```ask +\S'
     and ((p_before is null and p_id is null) or (c.created_at,c.id)<(p_before,p_id))
   order by c.created_at desc,c.id desc limit greatest(1,least(100,p_limit))
$$;

-- 쓰기 권한을 가진 글쓴이가 처리한다. 요청자도 자기 요청을 재개할 수 있다.
create function blog.set_comment_resolved(p_comment uuid, p_resolved boolean, p_revision integer)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor text := blog.login_writer();
  root blog.comments;
begin
  select c.* into root from blog.comments c
    join blog.draft_paragraphs p on p.id=c.paragraph_id
    join blog.drafts d on d.id=p.draft_id
   where auth.uid() is not null and d.author_id=public.workspace_owner('editor','write')
     and d.trashed_at is null and c.id=p_comment and c.reply_to is null and c.writer<>d.writer
     and p.content !~ '^```ask +\S' and (actor=d.writer or (not p_resolved and actor=c.writer))
   for update of c for share of d,p;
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
revoke all on function blog.list_pending_comments(integer,timestamptz,uuid), blog.set_comment_resolved(uuid,boolean,integer) from public,anon;
grant execute on function blog.list_pending_comments(integer,timestamptz,uuid), blog.set_comment_resolved(uuid,boolean,integer) to authenticated;

-- #321과 같은 트랜잭션. 일반 SQL, 글 상세, MCP 모두 이 경계를 지난다.
create function blog.notify_comment_thread() returns trigger
language plpgsql security definer set search_path = '' as $$
declare recipient text; destination uuid;
begin
  if new.reply_to is not null then return null; end if;
  select d.writer,a.login_id into recipient,destination
    from blog.draft_paragraphs p join blog.drafts d on d.id=p.draft_id
    join public.account a on a.key=d.writer
   where p.id=new.paragraph_id and d.trashed_at is null and d.writer<>new.writer
     and p.content !~ '^```ask +\S';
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
revoke all on function blog.notify_comment_thread() from public,anon,authenticated;
create trigger notify_comment_thread after insert or update of thread_revision on blog.comments
  for each row execute function blog.notify_comment_thread();
