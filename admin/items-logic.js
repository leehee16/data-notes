// 물건 대장 화면의 계산만 모은 곳(브라우저와 node 시험에서 같이 씀).
export const SOURCE_LABEL = new Map([
  ['coupang_api', '쿠팡'], ['naverpay_order', '네이버페이'], ['mail_order', '메일 주문'], ['taobao', '타오바오'], ['manual', '직접'],
]);
export const KINDS = [
  ['durable', '오래 쓰는 물건'], ['consumable', '소모품'], ['digital', '디지털'], ['service', '서비스'], ['food', '음식'], ['other', '기타'],
];
export const KIND_LABEL = new Map(KINDS);
export const STATES = [
  ['ordered', '주문함'], ['shipping', '배송 중'], ['received', '받음'], ['in_use', '쓰는 중'], ['stored', '보관 중'],
  ['used_up', '다 씀'], ['given', '선물로 줌'], ['discarded', '버림'], ['sold', '팖'], ['lost', '잃어버림'], ['returned', '반품'],
  ['unknown', '모름'],
];
export const STATE_LABEL = new Map(STATES);
// 보유 여부(있음/없음/오는 중/모름)와 그 안의 세부(쓰는 중, 없는 사유 등). items.state 하나로 저장.
export const HAVE = [['have', '있음'], ['gone', '없음'], ['coming', '오는 중'], ['unknown', '모름']];
export const HAVE_LABEL = new Map(HAVE);
export const HAVE_STATES = {
  have: ['in_use', 'stored', 'received'],
  gone: ['used_up', 'given', 'discarded', 'sold', 'lost', 'returned'],
  coming: ['ordered', 'shipping'],
  unknown: ['unknown'],
};
export function haveOf(state) {
  for (const [have, states] of Object.entries(HAVE_STATES)) if (states.includes(state)) return have;
  return 'unknown';
}
export const CONDITIONS = [['new', '새것'], ['good', '좋음'], ['fair', '보통'], ['worn', '낡음'], ['broken', '고장']];
export const CONDITION_LABEL = new Map(CONDITIONS);
// 개수대로 나눠 받을 수 있는 수량: 2~10의 정수. 10을 넘는 수량은 길이·개수 단위일 수 있어 나누지 않음.
export function splitCount(qty) {
  const n = Number(qty);
  return Number.isInteger(n) && n >= 2 && n <= 10 ? n : 0;
}
// hojin-apps item_products.category 검사 목록과 같아야 함.
export const CATEGORIES = ['공구','전자기기','컴퓨터·주변기기','가전','주방','생활용품','청소·세탁','욕실·위생','가구·인테리어',
  '의류','신발·가방·잡화','식품','건강·의약','뷰티','문구·사무','도서·음반','취미·운동','자동차','반려동물',
  '담배','디지털 콘텐츠','서비스','기타'];

// "a, b\nc" → ['a','b','c'] (빈 값·중복 제거, 12개·40자까지)
export function splitList(text) {
  const out = [];
  for (const part of String(text ?? '').split(/[,\n]/)) {
    const v = part.trim().slice(0, 40);
    if (v && !out.includes(v)) out.push(v);
    if (out.length === 12) break;
  }
  return out;
}

export function categoryLine(product) {
  if (!product?.category) return '';
  return product.subcategory ? `${product.category} › ${product.subcategory}` : product.category;
}

// 제품의 찾기용 글(짧은 이름·별칭·태그·분류·설명·모델·원래 이름)
export function productText(product) {
  if (!product) return [];
  return [product.short_name, product.name, product.model, product.category, product.subcategory, product.description,
    ...(product.aliases ?? []), ...(product.tags ?? [])].filter(Boolean);
}

const kstDate = new Intl.DateTimeFormat('en-CA', {timeZone:'Asia/Seoul', year:'numeric', month:'2-digit', day:'2-digit'});
export function kstDay(at) {
  if (!at) return '';
  const t = Date.parse(at);
  return Number.isFinite(t) ? kstDate.format(new Date(t)) : '';
}

export function money(amount, currency = 'KRW') {
  const n = Number(amount);
  if (amount == null || amount === '' || !Number.isFinite(n)) return '';
  if (currency === 'KRW' || !currency) return Math.round(n).toLocaleString('ko-KR') + '원';
  if (currency === 'CNY') return '¥' + n.toLocaleString('ko-KR', {maximumFractionDigits:2});
  return n.toLocaleString('ko-KR', {maximumFractionDigits:2}) + ' ' + currency;
}

// 같은 제품 키를 가진 확인 전 줄을 한 묶음으로. 쿠팡은 상품번호라 정확, 나머지는 이름이라 추정.
export function groupCandidates(rows, productOf = () => null) {
  const groups = new Map();
  for (const row of rows) {
    const key = row.product_key || 'row:' + row.id;
    let g = groups.get(key);
    if (!g) {
      g = {key, basis: row.product_key_basis || 'name_match', rows: [], name: row.product_name || '이름 없음', sources: new Set()};
      groups.set(key, g);
    }
    g.rows.push(row);
    g.sources.add(row.source);
  }
  return [...groups.values()].map(g => {
    g.rows.sort((a, b) => String(b.ordered_at ?? '').localeCompare(String(a.ordered_at ?? '')));
    const latest = g.rows[0];
    const currencies = new Set(g.rows.map(r => r.currency || 'KRW'));
    const product = productOf(g.key) ?? null;
    const name = latest.product_name || g.name;
    return {
      ...g,
      product,
      name,
      title: product?.short_name || name,
      detail: latest.product_detail || '',
      options: optionList(g.rows),
      count: g.rows.length,
      orders: new Set(g.rows.map(r => r.order_key || 'row:' + r.id)).size,
      lastDay: kstDay(latest.ordered_at),
      firstDay: kstDay(g.rows[g.rows.length - 1].ordered_at),
      total: currencies.size === 1 ? g.rows.reduce((s, r) => s + (Number(r.line_amount) || 0), 0) : null,
      currency: currencies.size === 1 ? [...currencies][0] : null,
      delivered: g.rows.every(r => r.delivered_at),
      qty: g.rows.reduce((sum, r) => sum + (Number(r.qty) || 1), 0),
      sources: [...g.sources],
      ids: g.rows.map(r => r.id),
    };
  }).sort((a, b) => b.lastDay.localeCompare(a.lastDay) || a.title.localeCompare(b.title, 'ko'));
}

// 줄마다의 옵션(같은 옵션은 수량을 합침): [{detail, qty}]
export function optionList(rows) {
  const out = new Map();
  for (const r of rows) {
    const d = String(r.product_detail ?? '').trim();
    if (!d) continue;
    out.set(d, (out.get(d) ?? 0) + (Number(r.qty) || 1));
  }
  return [...out].map(([detail, qty]) => ({detail, qty}));
}

export function optionText(options) {
  return options.map(o => o.qty > 1 ? `${o.detail} ×${o.qty}` : o.detail).join(' · ');
}

// 처음 고를 종류: 제품 보강 값이 있으면 그것, 없으면 세 번 넘게 샀을 때 소모품. 사람이 바꿈.
export function defaultKind(group) {
  if (group.product?.kind_hint) return group.product.kind_hint;
  const bought = Math.max(group.orders ?? group.count, ...group.rows.map(r => Number(r.times_bought) || 1));
  return bought >= 3 ? 'consumable' : 'durable';
}

export function matches(group, query, source, category = 'all') {
  if (source && source !== 'all' && !group.sources.includes(source)) return false;
  if (category && category !== 'all' && (group.product?.category ?? '') !== category) return false;
  const q = (query || '').trim().toLowerCase();
  if (!q) return true;
  return [group.name, group.detail, ...group.rows.map(r => r.platform || ''), ...productText(group.product)]
    .some(t => String(t).toLowerCase().includes(q));
}

export function itemMatches(item, product, query, category = 'all', have = 'all') {
  if (category && category !== 'all' && (product?.category ?? '') !== category) return false;
  if (have && have !== 'all' && haveOf(item.state) !== have) return false;
  const q = (query || '').trim().toLowerCase();
  if (!q) return true;
  return [item.name, item.location, item.note, ...(item.tags ?? []), ...productText(product)]
    .some(t => String(t ?? '').toLowerCase().includes(q));
}

// 조사 기록: 제품마다 가장 최근 것 하나.
export function latestResearch(rows) {
  const out = new Map();
  for (const r of rows) {
    const prev = out.get(r.product_id);
    if (!prev || String(r.requested_at) > String(prev.requested_at)) out.set(r.product_id, r);
  }
  return out;
}

// 산 날(KST) + 보증 개월 수 → 보증 끝나는 날(YYYY-MM-DD). 날짜가 없으면 ''.
export function warrantyUntil(acquiredAt, months) {
  const day = kstDay(acquiredAt);
  const m = Number(months);
  if (!day || !Number.isInteger(m) || m <= 0) return '';
  const [y, mo, d] = day.split('-').map(Number);
  const end = new Date(Date.UTC(y, mo - 1 + m, d));
  if (end.getUTCDate() !== d) end.setUTCDate(0); // 달 끝을 넘으면 그 달 마지막 날
  return end.toISOString().slice(0, 10);
}

// 조사 출처 주소는 https만 링크로.
export function safeUrl(url) {
  try {
    const u = new URL(String(url));
    return u.protocol === 'https:' ? u.href : '';
  } catch { return ''; }
}
