// 주인이 만들어 준 일회용 코드를 에이전트의 로그인으로 바꾸는 함수. 코드는 작업공간의 '에이전트' 화면(SQL issue_login_code)에서만 만든다.
// POST {"code": 코드} → {"token_hash": …}. 화면이 이 값으로 verifyOtp를 불러 로그인한다. 메일은 나가지 않는다.
// 코드가 곧 자격이라 로그인 없이 받고, 틀렸거나 이미 썼거나 10분이 지났으면 401.
const ORIGINS = [
  /^https:\/\/(www\.)?hojinlee\.com$/,
  /^https:\/\/data-notes-[a-z0-9-]+-leehee16s-projects\.vercel\.app$/,
];

Deno.serve(async req => {
  const origin = req.headers.get("origin") ?? "";
  const headers: Record<string, string> = {"cache-control": "no-store", vary: "origin", "access-control-allow-headers": "content-type, apikey, authorization, x-client-info"};
  if (ORIGINS.some(allowed => allowed.test(origin))) headers["access-control-allow-origin"] = origin;
  const answer = (status: number, body: Record<string, unknown>) => Response.json(body, {status, headers});
  if (req.method === "OPTIONS") return new Response(null, {status: 204, headers});
  if (req.method !== "POST") return answer(405, {error: "method"});
  const base = Deno.env.get("SUPABASE_URL"), service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!base || !service) return answer(503, {error: "server settings"});
  const call = (path: string, body: unknown) => fetch(base + path, {method: "POST", body: JSON.stringify(body), signal: AbortSignal.timeout(8000),
    headers: {apikey: service, authorization: "Bearer " + service, "content-type": "application/json"}});
  try {
    const code = (await req.json())?.code;
    if (typeof code !== "string" || !/^[0-9a-f]{32}$/.test(code)) return answer(401, {error: "code"});
    const used = await call("/rest/v1/rpc/use_login_code", {p_code: code});
    if (!used.ok) return answer(503, {error: "could not read the code"});
    const email = await used.json();
    if (!email) return answer(401, {error: "code"});
    const made = await call("/auth/v1/admin/generate_link", {type: "magiclink", email});
    const link = made.ok ? await made.json() : null;
    if (!link?.hashed_token) return answer(503, {error: "could not make the login"});
    return answer(200, {token_hash: link.hashed_token});
  } catch {
    return answer(400, {error: "request"});
  }
});
