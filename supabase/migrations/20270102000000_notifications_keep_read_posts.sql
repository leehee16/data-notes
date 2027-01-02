-- 읽은 글 알림도 알림센터 목록에 남긴다(#485). 받은 알림은 읽음과 상관없이 모두 돌려준다.
set local lock_timeout = '5s';

create or replace function public.list_notifications(p_before bigint default null, p_limit integer default 50)
returns table(id text,kind text,actor text,source_id uuid,created_at timestamptz,read_at timestamptz)
language sql stable security invoker set search_path='' as $$
  select n.id::text,n.kind,n.actor,n.source_id,n.created_at,n.read_at from account_inbox.notifications n
  where p_before is null or n.id<p_before
  order by n.id desc limit least(100,greatest(1,coalesce(p_limit,50)));
$$;
