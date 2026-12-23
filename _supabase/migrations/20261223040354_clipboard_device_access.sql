-- 클립보드 기기 연결: edge function(service_role)이 항목을 읽고 넣을 수 있게 함
grant select, insert on public.clipboard_items to service_role;
