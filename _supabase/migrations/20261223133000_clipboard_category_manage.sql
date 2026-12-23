-- 클립보드 분류 관리: 이름 바꾸기와 순서 (호진 12-23). 더하기만 함.
-- 항목은 분류의 key를 저장하므로 이름·순서를 바꿔도 항목과 분류의 연결은 그대로다.
-- 나중에 붙일 자동 분류 규칙은 clipboard_categories.id(또는 key)를 가리키게 한다.

-- 비어 있으면(새 분류) 맨 뒤에 만든 순서로 선다.
alter table public.clipboard_categories add column position integer;

grant update (name, position) on public.clipboard_categories to authenticated;
create policy clipboard_categories_update_owner on public.clipboard_categories for update to authenticated
  using (user_id = (select auth.uid()) and ((select auth.jwt())->'app_metadata'->'blog_admin') = 'true'::jsonb)
  with check (user_id = (select auth.uid()) and ((select auth.jwt())->'app_metadata'->'blog_admin') = 'true'::jsonb);

-- 받은 id 순서대로 1, 2, 3…을 한 번에 적는다. 권한은 위 정책이 본다.
create function public.order_clipboard_categories(p_ids uuid[])
returns void language sql security invoker set search_path to ''
as $function$
  update public.clipboard_categories c set position = o.n
  from unnest(p_ids) with ordinality o(id, n)
  where c.id = o.id;
$function$;
revoke all on function public.order_clipboard_categories(uuid[]) from public, anon;
grant execute on function public.order_clipboard_categories(uuid[]) to authenticated;
