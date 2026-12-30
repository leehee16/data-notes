-- 코멘트의 해결·미해결 상태를 쓰지 않기로 해(#348) MCP 도구 셋을 목록에서 뺀다. 계정별로 켜 둔 줄(account_tool)은 함께 지워진다.
-- blog.comments의 해결 칸과 blog.list_pending_comments·set_comment_resolved는 알림센터가 아직 부르므로 이 파일에서는 그대로 둔다.
set local lock_timeout = '5s';

delete from public.mcp_tool where name in ('list_pending_comments', 'resolve_comment', 'reopen_comment');
