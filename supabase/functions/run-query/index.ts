// run-query (hojin-apps) — 쿼리 편집기에서 hojin-apps를 고른 쿼리를 실행하는 창구. hojin-dw의 run-query(레포 hojin-infra)와 같은 코드다.
// 새 키나 비밀 값은 없다. 주인(OWNER) 로그인만 받는다. 글 관리에 들어올 수 있는 다른 계정은 403 {"error":"owner"}을 받는다.
// - 읽기 전용으로 한 문장만 실행한다. 시각은 한국 시각이고, 10초가 지나거나 500줄이 넘으면 멈춘다.
// POST {"sql":"select …"} → 200 {"columns":["영화",…],"rows":[["…",null],…],"fetched_at":"…"}. 값은 모두 글자이고, 없는 값은 null이다.
//   쿼리가 잘못됐으면 400 {"error":"sql","message":"…"}, select가 아니면 400 {"error":"select"}, 500줄이 넘으면 400 {"error":"many"}, 오래 걸리면 400 {"error":"slow"}
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createRemoteJWKSet, jwtVerify } from "npm:jose@5.9.6";
import postgres from "npm:postgres@3.4.5";
import { NotSelect, runQuery, TooMany } from "./run.js";

const APPS_AUTH = "https://wdbkbzholdoenplilwni.supabase.co/auth/v1";
const OWNER = "5b797113-584b-42dd-9347-f527b4a45589";
const ORIGINS = [
  /^https:\/\/hojinlee\.com$/,
  /^https:\/\/www\.hojinlee\.com$/,
  /^https:\/\/data-notes-peach\.vercel\.app$/,
  /^https:\/\/data-notes-[a-z0-9-]+-leehee16s-projects\.vercel\.app$/,
];
const jwks = createRemoteJWKSet(new URL(APPS_AUTH + "/.well-known/jwks.json"));
const sql = postgres(Deno.env.get("SUPABASE_DB_URL")!, { max: 1, prepare: false });

function cors(origin: string | null): Record<string, string> {
  const ok = origin && ORIGINS.some((re) => re.test(origin));
  return {
    ...(ok ? { "Access-Control-Allow-Origin": origin } : {}),
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "authorization, content-type",
    "Access-Control-Max-Age": "600",
    Vary: "Origin",
  };
}
function json(status: number, body: unknown, origin: string | null) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors(origin), "Content-Type": "application/json", "Cache-Control": "private, no-store" },
  });
}

Deno.serve(async (req) => {
  const origin = req.headers.get("Origin");
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors(origin) });
  if (req.method !== "POST") return json(405, { error: "method" }, origin);
  const token = /^Bearer (.+)$/.exec(req.headers.get("Authorization") ?? "")?.[1];
  if (!token) return json(401, { error: "auth" }, origin);
  try {
    const { payload } = await jwtVerify(token, jwks, { issuer: APPS_AUTH, audience: "authenticated", algorithms: ["ES256"] });
    const meta = payload.app_metadata as Record<string, unknown> | undefined;
    if (payload.sub !== OWNER || meta?.blog_admin !== true) return json(403, { error: "owner" }, origin);
  } catch {
    return json(401, { error: "auth" }, origin);
  }
  let text: unknown;
  try { text = (await req.json())?.sql; } catch { /* 아래에서 걸린다 */ }
  if (typeof text !== "string" || !text.trim()) return json(400, { error: "empty" }, origin);
  try {
    return json(200, await runQuery(sql, text), origin);
  } catch (e) {
    if (e instanceof NotSelect) return json(400, { error: "select" }, origin);
    if (e instanceof TooMany) return json(400, { error: "many" }, origin);
    const code = (e as { code?: string }).code;
    if (code === "57014") return json(400, { error: "slow" }, origin);
    // 다섯 글자 코드는 Postgres가 쿼리를 읽거나 실행하다 알려 준 것이다
    if (/^[0-9A-Z]{5}$/.test(code ?? "")) return json(400, { error: "sql", message: (e as Error).message }, origin);
    console.error("run-query failed", e instanceof Error ? e.message : e);
    return json(500, { error: "query" }, origin);
  }
});
