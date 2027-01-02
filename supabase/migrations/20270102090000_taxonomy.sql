-- 분류에 쓰는 이름을 한 곳에 모으는 첫 단계: 새 스키마 taxonomy 와 빈 표 term.
--   taxonomy.term: 한 줄 = 분류에 쓰는 말 하나
-- 값 옮기기, 화면과 함수 연결, Data API 가 읽는 스키마 목록(pgrst.db_schemas)은 다음 단계다.
set local lock_timeout = '5s';

create schema taxonomy;
comment on schema taxonomy is '분류: 분류에 쓰는 이름';
grant usage on schema taxonomy to authenticated, service_role;

create table taxonomy.term (
  scheme text not null check (scheme ~ '^[a-z_]+$'),
  code text not null check (code ~ '^[a-z0-9_-]+$'),
  label_ko text not null,
  parent_code text,
  primary key (scheme, code),
  foreign key (scheme, parent_code) references taxonomy.term (scheme, code) on update cascade
);
comment on table taxonomy.term is '분류에 쓰는 말. 줄 하나가 말 하나';
comment on column taxonomy.term.scheme is '어느 목록인지';
comment on column taxonomy.term.code is '저장하는 영어 값';
comment on column taxonomy.term.label_ko is '화면에 보이는 한글 이름';
comment on column taxonomy.term.parent_code is '같은 목록 안의 상위 code. 비어 있으면 맨 위';

alter table taxonomy.term enable row level security;
revoke all on taxonomy.term from public, anon, authenticated, service_role;
grant select, insert, update, delete on taxonomy.term to authenticated;
grant select on taxonomy.term to service_role;

create policy term_read on taxonomy.term for select to authenticated
  using ((select public.workspace_owner('editor', 'read')) is not null);
create policy term_write on taxonomy.term for all to authenticated
  using ((select public.workspace_owner('editor', 'manage')) is not null)
  with check ((select public.workspace_owner('editor', 'manage')) is not null);
