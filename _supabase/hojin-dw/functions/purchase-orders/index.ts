// purchase-orders (hojin-dw) — 작업공간의 구매 화면이 주문 하나하나를 통째로 읽는 창구. 읽기만 하고 표나 뷰를 만들지 않는다.
// data-fill, recent-orders 와 같은 확인 방식이고 새 키나 비밀 값은 없다: 작업공간(hojin-apps) 로그인 세션의 access token 을 공개 JWKS 로 서명, 발급처, aud 를 확인하고, 호진 님(blog_admin)이거나 프로덕트나 물건 보기를 받은 계정만 받는다.
//
// POST → {orders:[{order_id, platform, order_no, at, status, total, discount, shipping_fee, currency, lines, payments, shipments, origins}]}    최근 주문부터. 취소·반품한 주문과 줄도 있다
//   lines:     {line_no, name, option, quantity, amount(그 줄 전체의 값), seller, status, shipment}
//   payments:  {method, amount, currency, at, status, canceled_amount, canceled_at, store, payee, ref_no, orders(이 결제가 이어진 주문의 수)}
//   shipments: {id, carrier, invoice_no, shipped_at, delivered_at, status}
//   status 는 지금 상태이고, 호진 님이 직접 받았다고 누른 것(received)도 들어간다. recorded 는 가게와 택배사의 기록만 본 상태. 주문, lines, shipments 에 모두 있다
//   origins:   주문 기록이 온 곳. origin_rule 이 원본 표와 번호 모양으로 정한다. rules.order_origin 이 생기면 그 표를 읽는다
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
// 주인이 아니면, 이 로그인이 프로덕트나 물건 보기를 지금 받았는지 작업공간 DB에 묻는다. 끄면 바로 막힌다.
async function mayRead(token: string) {
  for (const p_area of ["purchases", "things"]) {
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
    const [{ orders }] = await sql.begin("read only", (tx) => tx.unsafe(ORDERS)) as unknown as [{ orders: unknown[] }];
    return json(200, { orders }, origin);
  } catch (e) {
    console.error("purchase-orders failed", e instanceof Error ? e.message : e);
    return json(500, { error: "query" }, origin);
  }
});

const ORDERS = `
with origin_rule(source_table, message_id_like, origin) as (values
  ('bronze-archive', 'bulk/naver-mail/%', 'naver_mail'),
  ('bronze-archive', 'bulk/coupang/%', 'coupang_export'),
  ('bronze-archive', 'bulk/naverpay/%', 'naverpay_export'),
  ('taobao_order_file', '%', 'taobao_export'),
  ('apps_input_manual_order', '%', 'manual'),
  ('order_mail', repeat('_', 16), 'gmail'),
  ('order_mail', repeat('_', 64), 'naver_mail'),
  ('pg_payment_mail', repeat('_', 16), 'gmail'),
  ('pg_payment_mail', repeat('_', 64), 'naver_mail')
), code(said, status) as (values
  ('주문', 'ordered'), ('배송중', 'shipping'), ('배송완료', 'delivered'), ('구매확정', 'confirmed'), ('부분취소', 'partially_canceled'), ('취소', 'canceled'), ('반품', 'returned'), ('반송', 'returned')
), came as (
  select order_id, json_agg(origin order by origin) as origins from (
    select distinct s.order_id, r.origin from silver.order_source s join origin_rule r on r.source_table = s.source_table and s.message_id like r.message_id_like) x group by 1
), item as (
  select i.order_id, json_agg(json_build_object('line_no', i.line_no, 'name', i.product_name, 'option', i.option_name, 'quantity', i.quantity, 'amount', i.amount,
    'seller', i.seller, 'status', g.status, 'received', coalesce(w.received, b.received, false), 'recorded', code.status, 'shipment', i.shipment_id) order by i.line_no) as lines,
    bool_or(coalesce(w.received, b.received, false)) as received
  from silver.order_item i left join gold.order_item_status g using (order_id, line_no) left join bronze.apps_input_order_item w using (order_id, line_no)
  left join silver.shipment s using (shipment_id) left join bronze.apps_input_shipment b using (shipment_id) left join code on code.said = coalesce(s.status, i.status) group by 1
), paid as (
  select c.order_id, json_agg(json_build_object('method', coalesce(p.method_name, p.method), 'amount', p.amount, 'currency', p.currency, 'at', p.paid_at, 'status', p.status,
    'canceled_amount', p.canceled_amount, 'canceled_at', p.canceled_at, 'store', p.store_name, 'payee', p.payee, 'ref_no', p.ref_no,
    'orders', (select count(*) from silver.order_payment o where o.payment_id = p.payment_id)) order by p.amount desc, p.payment_id) as payments
  from silver.order_payment c join silver.payment p using (payment_id) group by 1
), sent as (
  select order_id, json_agg(json_build_object('id', shipment_id, 'carrier', s.carrier, 'invoice_no', s.invoice_no, 'shipped_at', s.shipped_at,
    'delivered_at', s.delivered_at, 'status', g.status, 'received', coalesce(b.received, false), 'recorded', code.status) order by s.shipped_at, shipment_id) as shipments
  from (select distinct order_id, shipment_id from silver.order_item where shipment_id is not null) i
  join silver.shipment s using (shipment_id) left join gold.shipment_status g using (shipment_id) left join bronze.apps_input_shipment b using (shipment_id) left join code on code.said = s.status group by 1
)
select coalesce(json_agg(json_build_object('order_id', o.order_id, 'platform', o.platform, 'order_no', o.order_no, 'at', o.ordered_at, 'status', g.status, 'received', coalesce(item.received, false), 'recorded', code.status,
  'total', o.total_amount, 'discount', o.discount_amount, 'shipping_fee', o.shipping_fee, 'currency', o.currency,
  'lines', coalesce(item.lines, '[]'), 'payments', coalesce(paid.payments, '[]'), 'shipments', coalesce(sent.shipments, '[]'), 'origins', coalesce(came.origins, '[]'))
  order by o.ordered_at desc, o.order_id), '[]') as orders
from silver.orders o left join gold.order_status g using (order_id) left join code on code.said = o.status left join item using (order_id) left join paid using (order_id) left join sent using (order_id) left join came using (order_id)`;
