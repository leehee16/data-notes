// 계정 관리의 '계정 추가'. 에이전트의 로그인을 만들고 계정 줄을 넣는다. 비밀번호는 정하지 않는다(계정 관리에서 따로).
// POST {"name": 이름, "email": 이메일} → 200 {"account": 새 key}
// 더해도 되는 사람인지는 DB의 함수 workspace_owner가, 계정 줄은 account_add가 부른 사람의 토큰으로 정한다.
// 새 키는 없고, 로그인은 이 함수에 이미 있는 서버 값으로 만든다.
const ORIGINS = [
  /^https:\/\/hojinlee\.com$/,
  /^https:\/\/www\.hojinlee\.com$/,
];
function answer(status: number, body: Record<string, unknown> | null, origin: string | null) {
  const headers: Record<string, string> = {
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "authorization, content-type",
    "Access-Control-Max-Age": "600",
    "Cache-Control": "no-store",
    Vary: "Origin",
  };
  if (origin && ORIGINS.some(allowed => allowed.test(origin))) headers["Access-Control-Allow-Origin"] = origin;
  return body ? Response.json(body, {status, headers}) : new Response(null, {status, headers});
}

Deno.serve(async req => {
  const origin = req.headers.get("Origin");
  if (req.method === "OPTIONS") return answer(204, null, origin);
  if (req.method !== "POST") return answer(405, {error: "method"}, origin);
  const caller = req.headers.get("Authorization");
  if (!caller?.startsWith("Bearer ")) return answer(401, {error: "auth"}, origin);
  const base = Deno.env.get("SUPABASE_URL"), service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"), open = Deno.env.get("SUPABASE_ANON_KEY");
  if (!base || !service || !open) return answer(503, {error: "server settings"}, origin);
  const rpc = (name: string, body: Record<string, unknown>) => fetch(`${base}/rest/v1/rpc/${name}`, {
    method: "POST", headers: {apikey: open, authorization: caller, "content-type": "application/json"},
    body: JSON.stringify(body), signal: AbortSignal.timeout(8000),
  });
  const admin = (path: string, method: string, body?: Record<string, unknown>) => fetch(`${base}/auth/v1/admin/users${path}`, {
    method, headers: {apikey: service, authorization: "Bearer " + service, "content-type": "application/json"},
    body: body && JSON.stringify(body), signal: AbortSignal.timeout(10000),
  });
  try {
    const {name, email} = await req.json().catch(() => ({}));
    if (typeof name !== "string" || typeof email !== "string" || !name.trim() || name.length > 40 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return answer(400, {error: "input"}, origin);
    }
    const asked = await rpc("workspace_owner", {p_area: "accounts", p_access: "manage"});
    if (asked.status === 401 || asked.status === 403) return answer(401, {error: "auth"}, origin);
    if (!asked.ok) return answer(503, {error: "could not check"}, origin);
    if (typeof await asked.json() !== "string") return answer(403, {error: "not allowed"}, origin);
    const made = await admin("", "POST", {email, email_confirm: true});
    const user = await made.json().catch(() => ({}));
    if (!made.ok || typeof user.id !== "string") {
      const code = user.error_code ?? user.code ?? "";
      console.error("account-create", made.status, code);
      if (code === "email_exists" || code === "user_already_exists") return answer(409, {error: "exists"}, origin);
      return answer(503, {error: "could not create"}, origin);
    }
    const added = await rpc("account_add", {p_name: name, p_email: email, p_login: user.id}).catch(() => null);
    if (added?.ok) return answer(200, {account: await added.json()}, origin);
    console.error("account-create add", added?.status ?? "no answer");
    // 계정 줄을 못 넣으면 방금 만든 로그인을 지워서, 같은 이메일로 다시 할 수 있게 한다
    await admin("/" + user.id, "DELETE").catch(() => null);
    return answer(503, {error: "could not create"}, origin);
  } catch {
    return answer(503, {error: "failed"}, origin);
  }
});
