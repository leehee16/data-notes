alter table public.model_quota_latest
  add column if not exists severity text,
  add column if not exists locked_reason text,
  add column if not exists usage_breakdown jsonb,
  add column if not exists scoped_limits jsonb;
alter table public.model_quota_history
  add column if not exists severity text,
  add column if not exists locked_reason text,
  add column if not exists usage_breakdown jsonb,
  add column if not exists scoped_limits jsonb;
comment on column public.model_quota_latest.severity is '공급자가 준 한도 상태 (normal/warning/critical 등)';
comment on column public.model_quota_latest.locked_reason is '한도로 막혔을 때 사유, 평소 null';
comment on column public.model_quota_latest.usage_breakdown is '창 안 사용 출처별 비율 {key: {name, pct_of_usage, pct_of_limit}} (주간 창만)';
comment on column public.model_quota_latest.scoped_limits is '모델별 하위 한도 [{key, name, used_pct, remaining_pct, allowance_pct_of_window, resets_at}] (주간 창만)';
