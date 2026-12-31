-- 알림 신호에 무엇이 바뀌었는지(종류와 번호)를 담는다. 화면은 그것만 다시 읽는다. 내용은 싣지 않는다.
-- 예: {"kind":"notification","ids":["41"]}, {"kind":"comment","ids":["3000…"]}. realtime.send가 id 칸을 덧붙인다.
-- 옛 화면은 담긴 것을 보지 않고 전부 다시 읽으므로 그대로 동작한다.
set local lock_timeout = '5s';

-- 받는 계정마다 한 번. 한꺼번에 20건이 넘게 바뀌면 번호는 빼고 종류만 보낸다.
create or replace function account_inbox.signal_change() returns trigger language plpgsql security definer set search_path='' as $$
declare destination record;
begin
  for destination in
    select a.login_id, case when count(*) <= 20 then jsonb_agg(c.id::text order by c.id) end as ids
    from changed c join public.account a on a.key=c.recipient
    where a.login_id is not null group by a.login_id
  loop
    perform realtime.send(
      jsonb_strip_nulls(jsonb_build_object('kind','notification','ids',destination.ids)),
      'changed','inbox:'||destination.login_id::text,true);
  end loop;
  return null;
end $$;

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
    perform realtime.send(jsonb_build_object('kind','comment','ids',jsonb_build_array(new.id)),
      'changed','inbox:'||destination::text,true);
  end if;
  return null;
end $$;
