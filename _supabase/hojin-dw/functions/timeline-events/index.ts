// timeline-events (hojin-dw) — 작업공간 타임라인이 hojin-dw의 기록을 읽는 창구.
// 2026-12-20 호진 님의 "적용하기"로 hojin-dw에 verify_jwt off로 배포했다.
//
// 새 키나 비밀 값을 만들지 않는다.
// - 들어오는 요청: 작업공간(hojin-apps)에 로그인한 세션의 access token (Authorization: Bearer).
//   hojin-apps는 ES256 비대칭 서명을 쓰므로 공개 JWKS만으로 서명을 확인한다.
//   발급처, aud, 소유자 UUID, app_metadata.blog_admin을 모두 확인한다.
// - DB 읽기: 엣지 함수에 기본으로 들어 있는 SUPABASE_DB_URL로 timeline_gold.list_events만 부른다.
//
// POST {"from":"YYYY-MM-DD","to":"YYYY-MM-DD","sources":["order",...]?}
//   to는 그날을 빼고(반열린 구간), 구간은 최대 400일.
// 200 {"events":[...]}  401 로그인 확인 실패  400 잘못된 요청

import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createRemoteJWKSet, jwtVerify } from "npm:jose@5.9.6";
import postgres from "npm:postgres@3.4.5";

const APPS_AUTH = "https://wdbkbzholdoenplilwni.supabase.co/auth/v1";
const OWNER = "5b797113-584b-42dd-9347-f527b4a45589"; // 작업공간 소유자 (hojin-apps auth.users)
const SOURCES = new Set(["order", "delivery", "life", "mail"]);
const MAX_DAYS = 400;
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

  let body: { from?: unknown; to?: unknown; sources?: unknown };
  try {
    body = await req.json();
  } catch {
    return json(400, { error: "body" }, origin);
  }
  const { from, to } = body;
  if (!isDay(from) || !isDay(to)) return json(400, { error: "range" }, origin);
  const days = (Date.parse(to) - Date.parse(from)) / 86400000;
  if (days <= 0 || days > MAX_DAYS) return json(400, { error: "range" }, origin);
  let sources: string[] | null = null;
  if (body.sources != null) {
    if (!Array.isArray(body.sources) || !body.sources.every((s) => typeof s === "string" && SOURCES.has(s))) {
      return json(400, { error: "sources" }, origin);
    }
    sources = body.sources as string[];
    if (!sources.length) return json(200, { events: [] }, origin);
  }

  try {
    const events = await sql`
      select id, at, day::text as day, date_precision as "precision", source, kind, origin, title, detail, amount, currency, ref
      from timeline_gold.list_events(${from}::date, ${to}::date, ${sources}::text[], 3000)`;
    return json(200, { events }, origin);
  } catch (e) {
    console.error("timeline-events query failed", e instanceof Error ? e.message : e);
    return json(500, { error: "query" }, origin);
  }
});
