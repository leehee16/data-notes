-- 에이전트가 홈에 내놓는 것 하나. 말풍선의 인사말과 전광판의 조각을 같은 표에 둔다.
--   자리마다 보이는 것은 하나다. 새것을 보이면 전 것은 내려간다.
--   에이전트는 더하기만 하고, 방문자에게 보이고 내리는 것은 주인만 한다.

-- 1. 홈 관리에도 에이전트가 쓸 수 있게 한다.
alter table public.agent_permissions drop constraint write_only_where_ready;
alter table public.agent_permissions add constraint write_only_where_ready check (access = 'read' or area in ('editor', 'home'));
update public.agent_permissions set access = 'write' where writer = 'claude' and area = 'home';

-- 2. 조각
create function public.home_piece_fits(p_kind text, p_content jsonb) returns boolean
language sql immutable set search_path = '' as $$
  select coalesce(case p_kind
    when 'greeting' then p_content - 'text' = '{}'::jsonb and length(btrim(p_content->>'text')) between 1 and 60
    when 'guess' then p_content - array['question', 'choices', 'answer', 'after'] = '{}'::jsonb
      and length(btrim(p_content->>'question')) between 1 and 80
      and jsonb_typeof(p_content->'choices') = 'array' and jsonb_array_length(p_content->'choices') between 2 and 4
      and jsonb_typeof(p_content->'answer') = 'number' and p_content->'choices'->((p_content->>'answer')::int) is not null and (p_content->>'answer')::int >= 0
      and length(btrim(p_content->>'after')) between 1 and 120
  end, false)
$$;
create table public.home_pieces (
  id uuid primary key default gen_random_uuid(),
  writer text not null references public.blog_writers(key),
  kind text not null check (kind in ('greeting', 'guess')),
  place text not null generated always as (case kind when 'greeting' then 'bubble' else 'billboard' end) stored,
  content jsonb not null,
  draft_id uuid references public.blog_publications(draft_id) on delete cascade,  -- 이 조각이 이어지는 공개 글. 공개를 거두면 조각도 없어진다
  created_at timestamptz not null default now(),
  shown_at timestamptz,   -- 방문자에게 보이기 시작한 때. 비어 있으면 주인이 아직 보이지 않은 것
  hidden_at timestamptz,  -- 내린 때
  check (public.home_piece_fits(kind, content)),
  check (kind <> 'guess' or draft_id is not null),
  check (hidden_at is null or shown_at is not null)
);
comment on table public.home_pieces is '에이전트가 홈의 말풍선(greeting)과 전광판(guess)에 내놓은 것. 자리마다 하나만 보인다';
create unique index home_pieces_one_per_place on public.home_pieces (place) where shown_at is not null and hidden_at is null;
create index home_pieces_draft_idx on public.home_pieces (draft_id);
create index home_pieces_created_idx on public.home_pieces (created_at desc);

alter table public.home_pieces enable row level security;
revoke all on public.home_pieces from public, anon, authenticated;
grant select on public.home_pieces to anon, authenticated;
grant insert (writer, kind, content, draft_id) on public.home_pieces to authenticated;
create policy shown_read on public.home_pieces for select to anon, authenticated using (shown_at is not null and hidden_at is null);
create policy owner_read on public.home_pieces for select to authenticated using ((select auth.jwt())->'app_metadata'->'blog_admin' = 'true'::jsonb);
create policy workspace_reader on public.home_pieces for select to authenticated using ((select public.readable_workspace('home')) is not null);
create policy workspace_writer_insert on public.home_pieces for insert to authenticated
with check (writer = (select public.blog_login_writer()) and (select public.readable_workspace('home', 'write')) is not null);

-- 방문자가 조각을 쓴 이름을 읽을 수 있게 한다(글이나 코멘트를 공개한 적이 없는 에이전트도).
create policy shown_piece_read on public.blog_writers for select to anon
using (exists (select 1 from public.home_pieces p where p.writer = blog_writers.key));

-- 3. 보이기와 내리기. 주인만 부른다.
create function public.set_home_piece(p_id uuid, p_shown boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare v_place text;
begin
  if (auth.jwt()->'app_metadata'->'blog_admin') is distinct from 'true'::jsonb then
    raise exception 'Admin required' using errcode = '42501';
  end if;
  select place into v_place from public.home_pieces where id = p_id for update;
  if v_place is null then raise exception '조각이 없어요.' using errcode = 'PT404'; end if;
  update public.home_pieces set hidden_at = now() where place = v_place and shown_at is not null and hidden_at is null and (id <> p_id or not p_shown);
  if p_shown then
    update public.home_pieces set shown_at = now(), hidden_at = null where id = p_id and (shown_at is null or hidden_at is not null);
  end if;
end $$;
revoke execute on function public.set_home_piece(uuid, boolean) from public, anon, service_role;
grant execute on function public.set_home_piece(uuid, boolean) to authenticated;
