-- things v5 2단계: 운영 화면이 have/gone_reason으로 바뀐 뒤 옛 열 지우기(호진이 묻지 않은 것: 세부 상태, 물건 상태, 위치, 없어진 날).
alter table public.items drop column if exists state, drop column if exists condition,
  drop column if exists location, drop column if exists ended_at;
