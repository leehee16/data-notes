// 구매 연결 화면의 계산만 모은 곳(브라우저와 node 시험에서 같이 씀).

const dayFormat = new Intl.DateTimeFormat('en-CA', {timeZone:'Asia/Seoul', year:'numeric', month:'2-digit', day:'2-digit'});
const timeFormat = new Intl.DateTimeFormat('ko-KR', {timeZone:'Asia/Seoul', hour:'2-digit', minute:'2-digit', hour12:false});

export function kstDay(at) {
  const t = Date.parse(at ?? '');
  return Number.isFinite(t) ? dayFormat.format(new Date(t)) : null;
}
export function kstTime(at) {
  const t = Date.parse(at ?? '');
  return Number.isFinite(t) ? timeFormat.format(new Date(t)) : '';
}
export function addDays(day, n) {
  return new Date(Date.parse(day + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10);
}
export function money(amount, currency = 'KRW') {
  const n = Number(amount);
  if (amount == null || amount === '' || !Number.isFinite(n)) return '';
  if (!currency || currency === 'KRW') return Math.round(n).toLocaleString('ko-KR') + '원';
  if (currency === 'CNY') return '¥' + n.toLocaleString('ko-KR', {maximumFractionDigits:2});
  return n.toLocaleString('ko-KR', {maximumFractionDigits:2}) + ' ' + currency;
}

// 기록 한 줄이 어디서 온 것인지
const MAIL_PAYMENT = new Map([
  ['card_alert', '카드 알림 메일'], ['pg_receipt', '결제대행 영수증 메일'], ['wallet_receipt', '간편결제 영수증 메일'],
  ['cancelled', '취소 메일'],
]);
export function recordLabel(r) {
  if (!r) return '';
  if (r.source === 'coupang') return '쿠팡 주문';
  if (r.source === 'naverpay') return '네이버페이 주문';
  if (r.source === 'taobao') return '타오바오 주문';
  if (r.source === 'mail' && r.mail_kind === 'order') return '주문 메일';
  if (r.source === 'mail') return MAIL_PAYMENT.get(r.status_source) ?? '결제 메일';
  return r.source ?? '기록';
}

export const STATE = new Map([
  ['ok', {label:'금액 맞음', tone:'ok'}],
  ['mismatch', {label:'금액 안 맞음', tone:'bad'}],
  ['no_payment', {label:'결제 못 찾음', tone:'bad'}],
  ['cancelled', {label:'취소됨', tone:null}],
  ['no_lines', {label:'상품 없음', tone:null}],
]);

// 쇼핑몰 이름은 우리말로, 모르는 곳은 판매처 이름 그대로
const PLATFORM = new Map([
  ['coupang', '쿠팡'], ['coupang_eats', '쿠팡이츠'], ['coupang_wow', '쿠팡 와우'], ['naverpay', '네이버페이'],
  ['naver_webtoon', '네이버웹툰'], ['naver_plus', '네이버플러스'], ['naver_series', '네이버시리즈'], ['taobao', '타오바오'],
  ['cgv', 'CGV'], ['ssg', 'SSG'], ['tving', '티빙'], ['openai', 'OpenAI'], ['cloudflare', 'Cloudflare'],
  ['kyobo', '교보문고'], ['aladin', '알라딘'], ['neople', '네오플'], ['fastcampus', '패스트캠퍼스'],
]);
export function canonicalMember(p) {
  return p?.members?.find(m => m.canonical) ?? p?.members?.[0] ?? null;
}
export function storeName(p) {
  const canon = canonicalMember(p);
  return PLATFORM.get(canon?.platform) || canon?.seller || canon?.platform || recordLabel(canon) || '이름 없는 결제';
}

export function shortDay(day, today) {
  if (!day) return '';
  const [y, m, d] = String(day).split('-').map(Number);
  const text = `${m}/${d}`;
  return today && String(y) !== today.slice(0, 4) ? `${y}/${text}` : text;
}
export function longDay(day, today) {
  if (!day) return '';
  const [y, m, d] = String(day).split('-').map(Number);
  const text = `${m}월 ${d}일`;
  return today && String(y) !== today.slice(0, 4) ? `${y}년 ${text}` : text;
}

const DELIVERY = new Map([
  ['delivered', '도착'], ['shipped', '발송'], ['delivery_tomorrow', '내일 도착 예정'], ['delivery_scheduled', '도착 예정'],
  ['shipping_delayed', '지연'], ['returned', '반품'], ['return_requested', '반품 요청'], ['exchange', '교환'],
]);
export function deliveryText(delivery, today) {
  if (!delivery) return '';
  return [shortDay(delivery.day, today), DELIVERY.get(delivery.type) ?? delivery.type].filter(Boolean).join(' ');
}

// 자동으로 이어진 것은 '인식', 사람이 붙인 것은 '직접'
const isOrderRecord = m => ['coupang', 'naverpay', 'taobao'].includes(m.source) || m.mail_kind === 'order';
export function orderSeen(p) {
  if (!p?.has_order) return null;
  const orders = (p.members ?? []).filter(isOrderRecord);
  return orders.length && orders.every(m => m.manual && !m.canonical) ? '직접' : '인식';
}

export function paymentSummary(p, today) {
  const row = (p.payments ?? []).find(r => r.direction === 'charge') ?? p.payments?.[0];
  const method = row?.method ? row.method + (row.installment > 1 ? ` ${row.installment}개월` : '') : '';
  return [longDay(p.day, today), method].filter(Boolean).join(' · ');
}

export function paymentText(row) {
  const what = row.direction === 'refund' ? '환불' : row.direction === 'points' ? '포인트' : (row.method || '결제');
  const inst = row.installment > 1 ? ` ${row.installment}개월` : '';
  return `${row.day ?? ''} ${what}${inst} ${money(row.amount, row.currency)}`.trim();
}

export const lineKey = line => `${line.order_key}#${line.line_no}`;

// 이 기록에 할 수 있는 일: 맞음(추정 연결 확정), 떼기, 되돌리기(사람 결정 지우고 자동으로).
export function memberActions(purchase, member) {
  const many = (purchase?.members?.length ?? 0) > 1;
  const out = [];
  if (many && member.estimated) out.push('confirm');
  if (many) out.push('detach');
  if (member.manual) out.push('reset');
  return out;
}
