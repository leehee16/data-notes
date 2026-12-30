create table public.clipboard_categories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  key text not null default ('c_' || replace(gen_random_uuid()::text, '-', '')),
  name text not null check (name = btrim(name) and char_length(name) between 1 and 20),
  created_at timestamptz not null default now(),
  unique (user_id, key),
  unique (user_id, name)
);
alter table public.clipboard_categories enable row level security;
revoke all on public.clipboard_categories from public, anon, authenticated;
grant select, delete on public.clipboard_categories to authenticated;
grant insert (name) on public.clipboard_categories to authenticated;
create policy clipboard_categories_select_owner on public.clipboard_categories for select to authenticated
  using (user_id = (select auth.uid()) and ((select auth.jwt())->'app_metadata'->'blog_admin') = 'true'::jsonb);
create policy clipboard_categories_insert_owner on public.clipboard_categories for insert to authenticated
  with check (user_id = (select auth.uid()) and ((select auth.jwt())->'app_metadata'->'blog_admin') = 'true'::jsonb);
create policy clipboard_categories_delete_owner on public.clipboard_categories for delete to authenticated
  using (user_id = (select auth.uid()) and ((select auth.jwt())->'app_metadata'->'blog_admin') = 'true'::jsonb);

alter table public.clipboard_item_insights
  drop constraint clipboard_item_insights_category_check,
  add constraint clipboard_item_insights_category_check check (
    category ~ '^c_[0-9a-f]{32}$' or category = any (array['command','access_info','link','idea','todo','note','person','reference','personal_value','test']));

insert into public.clipboard_categories (user_id, key, name, created_at)
select u.user_id, d.key, d.name, now() + d.n * interval '1 millisecond'
from (select distinct user_id from public.clipboard_items) u
cross join (values (1,'note','메모'), (2,'reference','참고'), (3,'person','사람'),
  (4,'access_info','접속 정보'), (5,'command','명령어'), (6,'link','링크')) d(n, key, name);

create function public.save_clipboard_item(p_item_id uuid, p_title text, p_category text, p_content text, p_updated_at timestamptz)
returns boolean language plpgsql security definer set search_path to ''
as $function$
declare
  caller_id uuid := (select auth.uid());
begin
  if caller_id is null or ((select auth.jwt())->'app_metadata'->'blog_admin') is distinct from 'true'::jsonb then
    return false;
  end if;
  if p_category is not null and not exists
    (select 1 from public.clipboard_categories c where c.user_id = caller_id and c.key = p_category) then
    return false;
  end if;
  update public.clipboard_items set content = p_content
  where id = p_item_id and user_id = caller_id and deleted_at is null and updated_at = p_updated_at;
  if not found then return false; end if;

  insert into public.clipboard_item_insights as s
    (clipboard_item_id, user_id, rules_version, content_hash, status, source, category, title, keep, attempts, updated_at)
  values (p_item_id, caller_id, 'manual', md5(p_content), 'done', 'manual', p_category, nullif(btrim(p_title), ''), 'keep', 0, now())
  on conflict (clipboard_item_id) do update
    set content_hash = excluded.content_hash, status = 'done', source = 'manual', category = excluded.category,
        title = excluded.title, keep = 'keep', error = null, ai_requested_at = null, updated_at = now();
  return true;
end;
$function$;
revoke all on function public.save_clipboard_item(uuid, text, text, text, timestamptz) from public, anon;
grant execute on function public.save_clipboard_item(uuid, text, text, text, timestamptz) to authenticated;
