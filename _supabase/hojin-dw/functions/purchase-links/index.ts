// purchase-links (hojin-dw) — 작업공간 "구매 연결" 화면이 날짜별 구매를 읽고, 붙이고 떼는 창구.
// timeline-events와 같은 방식: 새 키를 만들지 않는다. hojin-apps 세션 토큰을 공개 JWKS로 확인하고,
// 엣지 함수에 기본으로 들어 있는 SUPABASE_DB_URL로 timeline_gold.purchase_* 함수만 부른다.
//
// POST {"op":"board","from":"YYYY-MM-DD","to":"YYYY-MM-DD","issues":bool}  → {"purchases":[...]}
// POST {"op":"feed","before":"YYYY-MM-DD","filter":"all|no_order|no_delivery|issues","since":"YYYY-MM-DD"?}
//   → {"purchases":[...],"next_before":"YYYY-MM-DD"|null,"counts":{...}}  (2주씩)
// POST {"op":"candidates","order_key":"..."}                                 → {"candidates":[...]}
// POST {"op":"decide","action":"attach|detach|confirm|reset","order_key":"...","target":"..."?} → {"result":{...}}

import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createRemoteJWKSet, jwtVerify } from "npm:jose@5.9.6";
import postgres from "npm:postgres@3.4.5";

const APPS_AUTH = "https://wdbkbzholdoenplilwni.supabase.co/auth/v1";
const OWNER = "5b797113-584b-42dd-9347-f527b4a45589"; // 작업공간 소유자 (hojin-apps auth.users)
const MAX_DAYS = 400;
const ACTIONS = new Set(["attach", "detach", "confirm", "reset"]);
const KEY = /^\S{3,200}$/;
const FILTERS = new Set(["all", "no_order", "no_delivery", "issues"]);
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
const isDay = (v: unknown): v is string =>
  typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && Number.isFinite(Date.parse(v + "T00:00:00Z"));

Deno.serve(async (req) => {
  const origin = req.headers.get("Origin");
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors(origin) });
  if (req.method !== "POST") return json(405, { error: "method" }, origin);

  const token = /^Bearer (.+)$/.exec(req.headers.get("Authorization") ?? "")?.[1];
  if (!token) return json(401, { error: "auth" }, origin);
  try {
    const { payload } = await jwtVerify(token, jwks, { issuer: APPS_AUTH, audience: "authenticated", algorithms: ["ES256"] });
    const meta = payload.app_metadata as Record<string, unknown> | undefined;
    if (payload.sub !== OWNER || meta?.blog_admin !== true) return json(401, { error: "auth" }, origin);
  } catch {
    return json(401, { error: "auth" }, origin);
  }

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return json(400, { error: "body" }, origin);
  }

  try {
    if (body.op === "board") {
      const { from, to } = body;
      if (!isDay(from) || !isDay(to)) return json(400, { error: "range" }, origin);
      const days = (Date.parse(to) - Date.parse(from)) / 86400000;
      if (days <= 0 || days > MAX_DAYS) return json(400, { error: "range" }, origin);
      const [row] = await sql`select timeline_gold.purchase_board(${from}::date, ${to}::date, ${body.issues === true}) as v`;
      return json(200, { purchases: row.v }, origin);
    }
    if (body.op === "feed") {
      const { before, filter, since } = body;
      if (!isDay(before) || (since != null && !isDay(since))) return json(400, { error: "range" }, origin);
      if (typeof filter !== "string" || !FILTERS.has(filter)) return json(400, { error: "filter" }, origin);
      const [row] = await sql`select timeline_gold.purchase_feed(${before}::date, ${filter}, ${(since as string) ?? null}::date) as v`;
      return json(200, row.v, origin);
    }
    if (body.op === "candidates") {
      if (typeof body.order_key !== "string" || !KEY.test(body.order_key)) return json(400, { error: "order_key" }, origin);
      const [row] = await sql`select timeline_gold.purchase_candidates(${body.order_key}) as v`;
      return json(200, { candidates: row.v }, origin);
    }
    if (body.op === "decide") {
      const { action, order_key, target } = body;
      if (typeof action !== "string" || !ACTIONS.has(action)) return json(400, { error: "action" }, origin);
      if (typeof order_key !== "string" || !KEY.test(order_key)) return json(400, { error: "order_key" }, origin);
      if (target != null && (typeof target !== "string" || !KEY.test(target))) return json(400, { error: "target" }, origin);
      if (action === "attach" && target == null) return json(400, { error: "target" }, origin);
      const [row] = await sql`select timeline_gold.purchase_decide(${action}, ${order_key}, ${(target as string) ?? null}) as v`;
      return json(200, { result: row.v }, origin);
    }
    return json(400, { error: "op" }, origin);
  } catch (e) {
    console.error("purchase-links failed", e instanceof Error ? e.message : e);
    return json(500, { error: "query" }, origin);
  }
});
