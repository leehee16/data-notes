// 작업공간 MCP: 에이전트가 제 계정으로 로그인해 글을 읽고 쓰는 창구.
// 로그인은 Supabase Auth의 OAuth 서버가 맡고(허용 화면은 사이트의 /oauth/consent/), 이 함수는 받은 토큰을 그대로 DB에 전한다.
// 무엇을 보고 쓸 수 있는지는 화면과 똑같이 account_access와 표의 정책이 정한다. 도구에는 공개와 지우기가 없다.
// 에이전트 계정은 '계정 관리'에서 켠 도구만 돈다(표 account_tool, 함수 tool_allowed).
// 토큰은 이 함수가 직접 확인하므로 verify_jwt를 끄고 배포한다. 토큰이 없으면 어디서 로그인하는지를 401로 알려 줘야 앱이 이어진다.
import { createMcpHandler } from "@modelcontextprotocol/server";
import { pipeline } from "@supabase/middleware";
import { withOAuthProtectedResource, withSupabase } from "@supabase/server";
import { workspaceServer } from "./server.ts";

Deno.serve(pipeline(
  [withOAuthProtectedResource(), withSupabase({auth: "user"})],
  (req, {supabase}) => createMcpHandler(() => workspaceServer(supabase)).fetch(req),
));
