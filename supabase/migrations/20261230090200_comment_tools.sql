-- 에이전트는 계정 관리에서 명시적으로 켜기 전까지 사용할 수 없다.
insert into public.mcp_tool(name,title,area,needs) values
 ('list_pending_comments','내 글의 미해결 코멘트','editor','read'),
 ('resolve_comment','코멘트 해결','editor','write'),
 ('reopen_comment','코멘트 재개','editor','write');
