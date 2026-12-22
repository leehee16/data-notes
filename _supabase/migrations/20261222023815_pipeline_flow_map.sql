-- 관제 흐름도: 상자(원천·fact 정제·활용)와 화살표(옮기는 주체, 상태를 정하는 관제 줄).
-- 화면(admin/collection-flow.js)이 이 두 표를 읽어 그린다. 호진 2026-12-22 "db로 옮기자".
create table public.pipeline_flow_nodes (
  owner_id uuid not null references auth.users(id) on delete cascade,
  node_id text not null check (node_id ~ '^[a-z][a-z0-9-]{0,39}$'),
  name text not null check (length(btrim(name)) between 1 and 60),
  detail text check (length(detail) <= 80),
  stage smallint not null check (stage between 0 and 2),
  row_pos numeric(5,1) not null check (row_pos >= 0),
  primary key (owner_id, node_id)
);
comment on column public.pipeline_flow_nodes.stage is '0 원천, 1 fact 정제(hojin-dw), 2 활용(hojin-apps)';
comment on column public.pipeline_flow_nodes.row_pos is '같은 단계 안의 줄. 0.5 단위로 두 줄 사이에 둘 수 있다';

create table public.pipeline_flow_edges (
  owner_id uuid not null,
  from_node text not null,
  to_node text not null,
  runner text not null check (length(btrim(runner)) between 1 and 40),
  name text not null check (length(btrim(name)) between 1 and 60),
  monitor_keys text[] not null default '{}',
  primary key (owner_id, from_node, to_node),
  foreign key (owner_id, from_node) references public.pipeline_flow_nodes(owner_id, node_id) on delete cascade,
  foreign key (owner_id, to_node) references public.pipeline_flow_nodes(owner_id, node_id) on delete cascade
);
comment on column public.pipeline_flow_edges.runner is '이 구간을 옮기는 주체: pg_cron, n8n, systemd, Claude 루틴 등';
comment on column public.pipeline_flow_edges.monitor_keys is '화살표 색을 정하는 관제 줄 key(monitor_status·pipeline·model). 여러 개면 가장 나쁜 상태, 비면 관제 없음';

alter table public.pipeline_flow_nodes enable row level security;
alter table public.pipeline_flow_edges enable row level security;
revoke all on public.pipeline_flow_nodes, public.pipeline_flow_edges from public, anon, authenticated;
grant select on public.pipeline_flow_nodes, public.pipeline_flow_edges to authenticated;
create policy pipeline_flow_nodes_owner on public.pipeline_flow_nodes for select to authenticated
  using (owner_id = (select auth.uid()) and ((select auth.jwt())->'app_metadata'->'blog_admin') = 'true'::jsonb);
create policy pipeline_flow_edges_owner on public.pipeline_flow_edges for select to authenticated
  using (owner_id = (select auth.uid()) and ((select auth.jwt())->'app_metadata'->'blog_admin') = 'true'::jsonb);

-- 첫 내용: 2026-12-22 화면에 적혀 있던 연결 목록 그대로. 주인은 관제 표(pipeline_inventory)의 주인.
with o as (select owner_id from public.pipeline_inventory group by owner_id)
insert into public.pipeline_flow_nodes (owner_id, node_id, name, detail, stage, row_pos)
select o.owner_id, n.* from o, (values
  ('gmail', 'Gmail', '메일함', 0, 0),
  ('naver-mailbox', '네이버 메일함', 'IMAP', 0, 1),
  ('home-assistant', 'Home Assistant', '홈서버', 0, 2),
  ('parcel-api', '택배 조회 서비스', '택배넷 API', 0, 3),
  ('clipboard', '클립보드', '복사한 내용', 0, 4),
  ('iphone', '아이폰', '알림', 0, 5),
  ('model-api', 'OpenAI · Claude', '사용량', 0, 6),
  ('orders', '주문·결제 fact', 'timeline_silver', 1, 0.5),
  ('bronze', '원본 보관함', 'bronze-archive', 1, 2),
  ('items', '물건', 'items', 2, 0.5),
  ('parcels', '택배 조회 결과', 'parcel_lookups', 2, 3),
  ('clipboard-items', '클립보드 항목·AI 결과', 'clipboard_items', 2, 4),
  ('iphone-notifications', '아이폰 알림', 'iphone_notification_events', 2, 5),
  ('quota', 'AI 사용량 기록', 'model_quota_history', 2, 6)
) as n(node_id, name, detail, stage, row_pos);

with o as (select owner_id from public.pipeline_inventory group by owner_id)
insert into public.pipeline_flow_edges (owner_id, from_node, to_node, runner, name, monitor_keys)
select o.owner_id, e.* from o, (values
  ('gmail', 'orders', 'Claude 루틴 · pg_cron', 'Gmail 분류 → 주문 변환', array['dw-table:mail_triage', 'dw-job:mail-to-orders']),
  ('naver-mailbox', 'orders', 'pg_cron', '네이버 메일 수집', array['dw-job:naver-mail-ingest']),
  ('naver-mailbox', 'bronze', 'pg_cron', '네이버 메일 수집', array['dw-job:naver-mail-ingest']),
  ('home-assistant', 'bronze', 'systemd', 'HA 기록 보관', array['pipeline:home-systemd:ha-export']),
  ('orders', 'items', '화면 열 때', '물건 후보 가져오기', array[]::text[]),
  ('parcel-api', 'parcels', 'pg_cron', '택배 조회', array['apps-job:parcel-worker']),
  ('clipboard', 'clipboard-items', '브라우저 · n8n', '클립보드 저장 · AI 정리', array[]::text[]),
  ('iphone', 'iphone-notifications', '아이폰 단축어', '알림 보내기', array['apps-table:iphone_notification_events']),
  ('model-api', 'quota', 'n8n', '사용량 수집', array['model:openai', 'model:anthropic'])
) as e(from_node, to_node, runner, name, monitor_keys);
