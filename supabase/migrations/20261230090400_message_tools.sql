-- 공동 편집 계정만 대상이다. 에이전트에는 계정 관리에서 도구별로 따로 허용한다.
insert into public.mcp_tool (name, title, area, needs) values
  ('list_message_recipients', '메시지 수신자', 'editor', 'write'),
  ('list_messages', '직접 메시지 보기', 'editor', 'read'),
  ('send_message', '직접 메시지 보내기', 'editor', 'write');
