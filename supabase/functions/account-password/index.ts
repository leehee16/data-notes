// 계정 관리에서 다른 계정의 비밀번호를 정하는 창구.
// POST {"account": 계정 key, "password": 정할 비밀번호} → 200 {"ok": true}
// 누가 누구의 것을 정할 수 있는지는 DB의 함수 account_login이 부른 사람의 토큰으로 답한다. 비밀번호는 남기지 않는다.
const ORIGINS = [
  /^https:\/\/hojinlee\.com$/,
  /^https:\/\/www\.hojinlee\.com$/,
  /^https:\/\/data-notes-[a-z0-9-]+-leehee16s-projects\.vercel\.app$/,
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
  try {
    const {account, password} = await req.json().catch(() => ({}));
    if (typeof account !== "string" || typeof password !== "string" || !password) return answer(400, {error: "input"}, origin);
    const asked = await fetch(`${base}/rest/v1/rpc/account_login`, {
      method: "POST", headers: {apikey: open, authorization: caller, "content-type": "application/json"},
      body: JSON.stringify({p_key: account}), signal: AbortSignal.timeout(8000),
    });
    if (asked.status === 401 || asked.status === 403) return answer(401, {error: "auth"}, origin);
    if (!asked.ok) return answer(503, {error: "could not check"}, origin);
    const login = await asked.json();
    if (typeof login !== "string") return answer(403, {error: "not allowed"}, origin);
    const saved = await fetch(`${base}/auth/v1/admin/users/${login}`, {
      method: "PUT", headers: {apikey: service, authorization: "Bearer " + service, "content-type": "application/json"},
      body: JSON.stringify({password}), signal: AbortSignal.timeout(10000),
    });
    if (saved.ok) return answer(200, {ok: true}, origin);
    const why = await saved.json().catch(() => ({}));
    console.error("account-password", saved.status, why.error_code ?? why.code ?? "");
    // 짧거나 쉬운 비밀번호
    if (saved.status === 422 || why.error_code === "weak_password") {
      return answer(422, {error: "weak", least: Number(/at least (\d+)/.exec(why.msg ?? why.message ?? "")?.[1]) || null}, origin);
    }
    return answer(503, {error: "could not save"}, origin);
  } catch {
    return answer(503, {error: "failed"}, origin);
  }
});
