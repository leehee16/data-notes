-- 글을 '읽음'으로 직접 표시한 기록. 글과 계정마다 한 줄이고, 계정마다 따로 남는다.
-- 줄이 없으면 안 읽음이다. 수신함을 열 때 남는 blog.inbox_views(수신함 확인)와는 별개이고, 기존 글은 옮기지 않는다.
set local lock_timeout = '5s';

create table blog.draft_reads (
  draft_id uuid not null references blog.drafts(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  read_at timestamptz not null default now(),
  read_revision integer not null,
  primary key (draft_id, user_id)
);
create index draft_reads_user on blog.draft_reads (user_id);
comment on table blog.draft_reads is '한 계정이 글을 직접 읽음으로 표시한 때. 줄이 없으면 안 읽음';
comment on column blog.draft_reads.draft_id is '읽은 글(blog.drafts.id)';
comment on column blog.draft_reads.user_id is '읽은 로그인 계정. 계정마다 따로 남는다';
comment on column blog.draft_reads.read_at is '읽음으로 표시한 때';
comment on column blog.draft_reads.read_revision is '읽음으로 표시할 때의 글 리비전. 지금 리비전이 더 크면 읽은 뒤 수정된 것이다';

alter table blog.draft_reads enable row level security;
revoke all on blog.draft_reads from public, anon, authenticated;
grant all on blog.draft_reads to service_role;
grant select on blog.draft_reads to authenticated;
grant insert (draft_id, read_revision, read_at) on blog.draft_reads to authenticated;
grant update (draft_id, read_revision, read_at) on blog.draft_reads to authenticated;
grant delete on blog.draft_reads to authenticated;

-- 내 줄만 보고 쓸 수 있다. 그리고 그 글을 읽을 수 있는 계정만(blog.drafts의 규칙을 따른다).
create policy own_draft_read on blog.draft_reads for all to authenticated
  using (user_id = (select auth.uid()) and exists (select 1 from blog.drafts d where d.id = draft_reads.draft_id))
  with check (user_id = (select auth.uid()) and exists (select 1 from blog.drafts d where d.id = draft_reads.draft_id));
