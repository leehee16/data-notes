// recent-orders (hojin-dw) — 대시보드의 '수신함'이 새로 산 물건을 읽는 창구.
// location-path와 같은 확인 방식이고 새 키나 비밀 값은 없다.
// - 들어오는 요청: 작업공간(hojin-apps) 로그인 세션의 access token. 공개 JWKS로 ES256 서명, 발급처, aud를 확인하고, 호진 님(blog_admin)이거나 대시보드 보기를 받은 계정만 받는다.
// - DB 읽기: 기본 SUPABASE_DB_URL로 silver.orders, silver.order_item, gold.order_status, gold.order_item_status, gold.unrecognized_order_item만 읽는다. 최근 30일의 주문이고, 구매 화면에서 제외한 줄은 뺀다.
// POST → 200 {"orders":[{"id":"…","platform":"coupang","at":"…","currency":"KRW","status":"delivered","items":[{"line_no":1,"name":"…","option":null,"quantity":1,"amount":9900,"status":"delivered"}]},…]} (최근 것부터). status는 두 뷰의 값 그대로: ordered, shipping, delivered, confirmed, canceled, returned, partially_canceled(주문만)
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createRemoteJWKSet, jwtVerify } from "npm:jose@5.9.6";
import postgres from "npm:postgres@3.4.5";

const APPS_AUTH = "https://wdbkbzholdoenplilwni.supabase.co/auth/v1";
const OWNER = "5b797113-584b-42dd-9347-f527b4a45589";
const ORIGINS = [
  /^https:\/\/hojinlee\.com$/,
  /^https:\/\/www\.hojinlee\.com$/,
  /^https:\/\/data-notes-peach\.vercel\.app$/,
  /^https:\/\/data-notes-[a-z0-9-]+-leehee16s-projects\.vercel\.app$/,
];
// 화면에 들어 있는 공개 키다. 비밀 값이 아니다.
const APPS_KEY = "sb_publishable_6OTKTwtN1Ml1IF2w9iXQsA_CSaI5AG6";
// 주인이 아니면, 이 로그인이 대시보드 보기를 지금 받았는지 작업공간 DB에 묻는다. 끄면 바로 막힌다.
async function mayRead(token: string) {
  for (const p_area of ["dashboard"]) {
    const res = await fetch(APPS_AUTH.replace("/auth/v1", "/rest/v1/rpc/workspace_owner"), {
      method: "POST",
      headers: { apikey: APPS_KEY, Authorization: "Bearer " + token, "Content-Type": "application/json" },
      body: JSON.stringify({ p_area }),
    });
    if (res.ok && await res.json() === OWNER) return true;
  }
  return false;
}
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
    const owner = payload.sub === OWNER && meta?.blog_admin === true;
    if (!owner && !(await mayRead(token))) return json(401, { error: "auth" }, origin);
  } catch {
    return json(401, { error: "auth" }, origin);
  }
  try {
    const orders = await sql`
      select o.order_id as id, o.platform, o.ordered_at as at, o.currency, s.status,
        jsonb_agg(jsonb_build_object('line_no', i.line_no, 'name', i.product_name, 'option', i.option_name, 'quantity', i.quantity, 'amount', i.amount, 'status', t.status) order by i.line_no) as items
      from silver.orders o join silver.order_item i using (order_id)
        join gold.order_status s using (order_id) join gold.order_item_status t using (order_id, line_no)
      where o.ordered_at >= now() - interval '30 days'
        and not exists (select 1 from gold.unrecognized_order_item u where u.order_id = i.order_id and u.line_no = i.line_no)
      group by o.order_id, o.platform, o.ordered_at, o.currency, s.status
      order by o.ordered_at desc`;
    return json(200, { orders }, origin);
  } catch (e) {
    console.error("recent-orders query failed", e instanceof Error ? e.message : e);
    return json(500, { error: "query" }, origin);
  }
});
