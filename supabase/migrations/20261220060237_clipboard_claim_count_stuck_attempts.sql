CREATE OR REPLACE FUNCTION clipboard_private.claim_clipboard_insights(p_limit integer DEFAULT 10, p_rules_version text DEFAULT 'organize-v2'::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  picked jsonb;
  ctx jsonb;
begin
  if p_limit is null or p_limit not between 1 and 30 then
    raise exception 'p_limit must be 1..30' using errcode = '22023';
  end if;

  -- 3번 잡혔는데도 저장까지 못 간 항목은 실패로 표시하고 더 잡지 않음
  update public.clipboard_item_insights s
     set status = 'failed', error = '3번 처리했지만 저장까지 가지 못함', updated_at = now()
   where s.status = 'processing' and s.claimed_at < now() - interval '15 minutes' and s.attempts >= 3;

  with cand as (
    select i.id, i.user_id, i.content, i.created_at, md5(i.content) h
    from public.clipboard_items i
    left join public.clipboard_item_insights s on s.clipboard_item_id = i.id
    where i.deleted_at is null
      and i.created_at < now() - interval '2 minutes'
      and (
        s.clipboard_item_id is null
        or s.rules_version is distinct from p_rules_version
        or s.content_hash is distinct from md5(i.content)
        or (s.status = 'processing' and s.claimed_at < now() - interval '15 minutes' and s.attempts < 3)
        or (s.status = 'failed' and s.attempts < 3)
      )
    order by i.created_at, i.id
    limit p_limit
    for update of i skip locked
  ), up as (
    insert into public.clipboard_item_insights as s (clipboard_item_id, user_id, rules_version, content_hash, status, attempts, claimed_at, updated_at)
    select c.id, c.user_id, p_rules_version, c.h, 'processing', 1, now(), now() from cand c
    on conflict (clipboard_item_id) do update
      set rules_version = excluded.rules_version,
          content_hash = excluded.content_hash,
          status = 'processing',
          -- 같은 내용·같은 규칙으로 다시 잡을 때는 실패든 멈춤이든 횟수를 늘림
          attempts = case when s.status in ('failed', 'processing') and s.rules_version = excluded.rules_version and s.content_hash = excluded.content_hash
                          then s.attempts + 1 else 1 end,
          error = null,
          claimed_at = now(),
          updated_at = now()
    returning s.clipboard_item_id
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', c.id,
           'content', left(c.content, 4000),
           'content_hash', c.h,
           'created_at', c.created_at,
           'archived', exists (select 1 from public.clipboard_archive a where a.clipboard_item_id = c.id)
         ) order by c.created_at), '[]'::jsonb)
  into picked
  from cand c join up u on u.clipboard_item_id = c.id;

  select coalesce(jsonb_agg(jsonb_build_object('id', n.id, 'content', left(n.content, 300), 'created_at', n.created_at) order by n.created_at), '[]'::jsonb)
  into ctx
  from public.clipboard_items n
  where n.deleted_at is null
    and not (n.id::text in (select x->>'id' from jsonb_array_elements(picked) x))
    and exists (
      select 1 from jsonb_array_elements(picked) x
      where n.created_at between (x->>'created_at')::timestamptz - interval '2 minutes'
                             and (x->>'created_at')::timestamptz + interval '2 minutes'
    );

  return jsonb_build_object('rules_version', p_rules_version, 'items', picked, 'context', ctx);
end;
$function$;
