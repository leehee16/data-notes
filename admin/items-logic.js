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
  ['used_up', '다 씀'], ['sold', '팖'], ['given', '줌'], ['discarded', '버림'], ['returned', '반품'],
];
export const STATE_LABEL = new Map(STATES);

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
export function groupCandidates(rows) {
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
    return {
      ...g,
      name: latest.product_name || g.name,
      detail: latest.product_detail || '',
      count: g.rows.length,
      lastDay: kstDay(latest.ordered_at),
      firstDay: kstDay(g.rows[g.rows.length - 1].ordered_at),
      total: currencies.size === 1 ? g.rows.reduce((s, r) => s + (Number(r.line_amount) || 0), 0) : null,
      currency: currencies.size === 1 ? [...currencies][0] : null,
      delivered: g.rows.every(r => r.delivered_at),
      sources: [...g.sources],
      ids: g.rows.map(r => r.id),
    };
  }).sort((a, b) => b.lastDay.localeCompare(a.lastDay) || a.name.localeCompare(b.name, 'ko'));
}

// 처음 고를 종류: 같은 상품을 세 번 넘게 샀으면 소모품, 아니면 오래 쓰는 물건. 사람이 바꿈.
export function defaultKind(group) {
  const bought = Math.max(group.count, ...group.rows.map(r => Number(r.times_bought) || 1));
  return bought >= 3 ? 'consumable' : 'durable';
}

export function matches(group, query, source) {
  if (source && source !== 'all' && !group.sources.includes(source)) return false;
  const q = (query || '').trim().toLowerCase();
  if (!q) return true;
  return [group.name, group.detail, ...group.rows.map(r => r.platform || '')].some(t => String(t).toLowerCase().includes(q));
}
