-- 답글이 달린 코멘트는 해결이다(#348). 답글을 저장하면 위 코멘트를 해결로 바꾸고, 이미 답글이 있는 코멘트도 해결로 바꾼다.
-- 답글을 누가 달았는지는 따지지 않는다. MCP resolve_comment/reopen_comment로 손으로 바꾸는 것은 그대로다.
set local lock_timeout = '5s';

create function blog.resolve_on_reply() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update blog.comments set resolved_at=new.created_at, resolved_by=new.writer, thread_revision=thread_revision+1
    where id=new.reply_to and resolved_at is null;
  return null;
end $$;
revoke all on function blog.resolve_on_reply() from public,anon,authenticated;
comment on function blog.resolve_on_reply() is '답글이 달리면 위 코멘트를 해결로 바꾼다';
create trigger resolve_on_reply after insert on blog.comments
  for each row when (new.reply_to is not null) execute function blog.resolve_on_reply();

-- 이미 답글이 있는 코멘트: 첫 답글의 때와 쓴 계정으로 적는다.
update blog.comments c set resolved_at=r.created_at, resolved_by=r.writer, thread_revision=c.thread_revision+1
  from (select distinct on (reply_to) reply_to, created_at, writer from blog.comments
         where reply_to is not null order by reply_to, created_at, id) r
 where c.id=r.reply_to and c.resolved_at is null;
