alter table public.clipboard_categories add column position integer;

grant update (name, position) on public.clipboard_categories to authenticated;
create policy clipboard_categories_update_owner on public.clipboard_categories for update to authenticated
  using (user_id = (select auth.uid()) and ((select auth.jwt())->'app_metadata'->'blog_admin') = 'true'::jsonb)
  with check (user_id = (select auth.uid()) and ((select auth.jwt())->'app_metadata'->'blog_admin') = 'true'::jsonb);

create function public.order_clipboard_categories(p_ids uuid[])
returns void language sql security invoker set search_path to ''
as $function$
  update public.clipboard_categories c set position = o.n
  from unnest(p_ids) with ordinality o(id, n)
  where c.id = o.id;
$function$;
revoke all on function public.order_clipboard_categories(uuid[]) from public, anon;
grant execute on function public.order_clipboard_categories(uuid[]) to authenticated;
