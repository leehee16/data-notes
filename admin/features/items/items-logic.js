// 물건 대장 화면의 계산만 모은 곳(브라우저와 node 시험에서 같이 씀).
export const SOURCE_LABEL = new Map([
  ['coupang_api', '쿠팡'], ['naverpay_order', '네이버페이'], ['mail_order', '메일 주문'], ['taobao', '타오바오'], ['manual', '직접'],
]);
export const KINDS = [
  ['durable', '오래 쓰는 물건'], ['consumable', '소모품'], ['digital', '디지털'], ['service', '서비스'], ['food', '음식'], ['other', '기타'],
];
export const KIND_LABEL = new Map(KINDS);
// 보유 여부는 있음/없음 둘만(items.have). 없으면 사유를 자유 글로(items.gone_reason).
export const HAVE = [['have', '소유함'], ['gone', '소유하지 않음']];
// 물건 카드의 소유 여부 고르기: 소유함 / 소유하지 않음 / 인식하지 않음(물건에서 빼고 '인식하지 않음' 탭으로).
export const HAVE_PICK = [...HAVE, ['ignored', '인식하지 않음']];
export function haveOf(item) {
  return item?.have === false ? 'gone' : 'have';
}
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

// 소유 시작: 직접 입력한 날 → 소유함으로 둔 날 → 주문일. {day, basis}, 없으면 null.
export function ownedSince(item) {
  if (!item) return null;
  if (item.owned_on) return {day: String(item.owned_on).slice(0, 10), basis: '직접 입력'};
  const marked = kstDay(item.owned_marked_at);
  if (marked) return {day: marked, basis: '소유함으로 둔 날'};
  const ordered = kstDay(item.acquired_at);
  return ordered ? {day: ordered, basis: '주문일'} : null;
}

// 크기·개수 한 줄: "1000ml · 12개 · 한 묶음 12개입". 없으면 빈 글.
function num(v) { const n = Number(v); return Number.isFinite(n) ? String(+n.toFixed(3)) : ''; }
export function sizeLine(product) {
  if (!product) return '';
  const parts = [];
  if (product.size_value != null && product.size_unit) parts.push(num(product.size_value) + product.size_unit);
  if (product.pack_count != null) parts.push(num(product.pack_count) + '개');
  if (product.inner_count != null) parts.push('한 묶음 ' + num(product.inner_count) + '개입');
  return parts.join(' · ');
}

// 고치기 칸의 숫자: 비우면 null, 0보다 큰 수만.
export function positiveOrNull(text) {
  const t = String(text ?? '').trim().replace(/,/g, '');
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) && n > 0 ? n : undefined;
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
    // 금액을 모르는 줄(null·빈 값)은 0원과 구분한다. 일부만 알면 확인된 금액만 더하고 partial로 표시.
    const known = g.rows.filter(r => r.line_amount != null && r.line_amount !== '' && Number.isFinite(Number(r.line_amount)));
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
      total: currencies.size === 1 && known.length ? known.reduce((s, r) => s + Number(r.line_amount), 0) : null,
      totalPartial: currencies.size === 1 && known.length > 0 && known.length < g.rows.length,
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
  // 묶음 안 모든 줄의 옵션(이전 구매 옵션 포함)도 찾는다.
  return [group.name, group.detail, ...group.rows.map(r => r.platform || ''), ...group.rows.map(r => r.product_detail || ''),
    ...(group.options ?? []).map(o => o.detail), ...productText(group.product)]
    .some(t => String(t).toLowerCase().includes(q));
}

// 데이터가 어디서 왔는지: 쇼핑몰 이름 + 받은 방식(주문 내역 / 주문 메일 / 주문 파일).
export const PLATFORM_LABEL = new Map([
  ['coupang', '쿠팡'], ['naverpay', '네이버페이'], ['aladin', '알라딘'], ['taobao', '타오바오'], ['ssg', 'SSG'],
  ['apple_store', 'Apple Store'], ['kyobo', '교보문고'], ['11st', '11번가'], ['casetify', 'CASETiFY'],
]);
const SOURCE_KIND = new Map([['coupang_api', '주문 내역'], ['naverpay_order', '주문 내역'], ['mail_order', '주문 메일'], ['taobao', '주문 파일'], ['manual', '직접 등록']]);
export function sourceLabel(row) {
  const shop = PLATFORM_LABEL.get(row?.platform) ?? row?.platform ?? '';
  const how = SOURCE_KIND.get(row?.source) ?? SOURCE_LABEL.get(row?.source) ?? row?.source ?? '';
  return [shop, how].filter(Boolean).join(' ');
}
// 주문 번호: 저장 키에서 앞 글자(coupang_order:, aladin- 등)를 떼고, 메일 id나 만든 키(16진 12자리)는 번호가 아니라 뺀다.
export function orderNumber(row) {
  const key = String(row?.order_key ?? '');
  if (!key || key.startsWith('gmail-')) return '';
  const n = key.replace(/^[a-z_]+:/, '').replace(new RegExp('^' + String(row?.platform ?? '').replace(/[^a-z0-9_]/gi, '') + '-'), '');
  return /^[0-9a-f]{12}$/.test(n) ? '' : n;
}
// 출처 한 줄을 펼쳤을 때 보여 줄 [이름, 값]. 빈 값은 뺀다.
export function sourceFacts(row) {
  const parcels = Array.isArray(row?.parcels) ? row.parcels.length : 0;
  return [
    ['받은 곳', sourceLabel(row)],
    ['상품명', row?.product_name],
    ['옵션', row?.product_detail],
    ['판매자', row?.seller],
    ['주문한 날', kstDay(row?.ordered_at)],
    ['받은 날', kstDay(row?.delivered_at)],
    ['수량', row?.qty != null && Number(row.qty) !== 1 ? String(+Number(row.qty)) : ''],
    ['금액', row?.line_amount != null && row.line_amount !== '' ? money(row.line_amount, row.currency) : ''],
    ['상태', row?.status_hint],
    ['택배', parcels ? `${parcels}개` : ''],
    ['주문 번호', orderNumber(row)],
  ].filter(([, v]) => v != null && String(v).trim() !== '');
}
// 묶음 풀기: 제품이 "한 묶음 N개입"(N ≥ 2)이고 아직 낱개로 풀지 않은(unit 없음) 물건이면 N, 아니면 0.
export function packCount(item, product) {
  const n = Number(product?.inner_count);
  const q = Number(item?.qty);
  if (item?.unit || !Number.isInteger(n) || n < 2 || !Number.isInteger(q) || q < 1) return 0;
  return n;
}
// 하나 떼어 낼 수 있는 수량: 낱개로 푼 물건(unit '개')은 2개 이상이면, 아니면 splitCount(2~10).
export function splitOneCount(item) {
  const q = Number(item?.qty);
  if (item?.unit === '개') return Number.isInteger(q) && q >= 2 ? q : 0;
  return splitCount(q);
}
// 묶음 풀기: 한 묶음 N개입이면 수량×N, 아니면 나눌 수 있는 수량. 낱개 물건 몇 개가 되는지(2~50), 못 풀면 0.
export const UNPACK_MAX = 50;
export function unpackPieces(item, product) {
  const pack = packCount(item, product);
  const n = pack ? Number(item.qty) * pack : splitOneCount(item);
  return n >= 2 && n <= UNPACK_MAX ? n : 0;
}
// 이력 한 줄의 글: 무엇이 바뀌었는지.
const FIELD_LABEL = new Map([['name', '이름'], ['tags', '내 태그'], ['owned_on', '직접 적은 날'], ['gone_reason', '없는 사유'], ['note', '메모'], ['warranty_until', '보증 끝 날'], ['reorder_every_days', '다시 살 주기']]);
export function eventText(e) {
  const d = e?.detail ?? {};
  switch (e?.kind) {
    case 'created': return d.from_item ? '묶음 풀기로 나옴' : '들어옴';
    case 'have': return '소유로 바꿈';
    case 'gone': return '소유하지 않음으로 바꿈';
    case 'kind': return `종류 바꿈: ${KIND_LABEL.get(d.from) ?? d.from ?? '?'} → ${KIND_LABEL.get(d.to) ?? d.to ?? '?'}`;
    case 'edit': return '고침: ' + (d.fields ?? []).map(f => FIELD_LABEL.get(f) ?? f).join(' · ');
    case 'unpack': return `묶음 풀기: 낱개 ${d.pieces ?? '?'}개로`;
    default: return e?.kind ?? '';
  }
}
// 실제 날짜 빠른 고르기: 오늘·어제·그제(KST).
export function quickDays(now = Date.now()) {
  return [['오늘', kstDay(new Date(now).toISOString())], ['어제', kstDay(new Date(now - 86400000).toISOString())], ['그제', kstDay(new Date(now - 2 * 86400000).toISOString())]];
}
// 기록한 때: KST 날짜와 시각.
const kstTime = new Intl.DateTimeFormat('ko-KR', {timeZone:'Asia/Seoul', hour:'2-digit', minute:'2-digit', hour12:false});
export function kstStamp(at) {
  const day = kstDay(at);
  return day ? `${day} ${kstTime.format(new Date(Date.parse(at)))}` : '';
}
// 시간순 정렬: newest(최신순) / oldest(오래된 순). 날짜 없는 것은 늘 맨 뒤.
export const SORTS = [['newest', '최신순'], ['oldest', '오래된 순']];
export function sortByTime(list, timeOf, order = 'newest') {
  const t = x => { const v = Date.parse(timeOf(x) ?? ''); return Number.isFinite(v) ? v : null; };
  return [...list].sort((a, b) => {
    const ta = t(a), tb = t(b);
    if (ta === null || tb === null) return (ta === null) - (tb === null);
    return order === 'oldest' ? ta - tb : tb - ta;
  });
}
// 소비재: 소모품과 식품(음식). 가지고 있는 소비재는 '소유'가 아니라 '소비재' 탭에 모인다.
export const CONSUMABLE_KINDS = new Set(['consumable', 'food']);
// 물건 탭 나누기: 없으면 gone, 있으면 소비재는 consumable, 나머지는 have.
export function itemTab(item) {
  if (haveOf(item) === 'gone') return 'gone';
  return CONSUMABLE_KINDS.has(item?.kind) ? 'consumable' : 'have';
}
export function itemMatches(item, product, query, category = 'all', have = 'all') {
  if (category && category !== 'all' && (product?.category ?? '') !== category) return false;
  if (have && have !== 'all' && itemTab(item) !== have) return false;
  const q = (query || '').trim().toLowerCase();
  if (!q) return true;
  return [item.name, item.gone_reason, item.note, ...(item.tags ?? []), ...productText(product)]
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
