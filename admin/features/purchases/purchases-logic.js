// 구매 연결 화면의 계산만 모은 곳(브라우저와 node 시험에서 같이 씀).

const dayFormat = new Intl.DateTimeFormat('en-CA', {timeZone:'Asia/Seoul', year:'numeric', month:'2-digit', day:'2-digit'});
const timeFormat = new Intl.DateTimeFormat('ko-KR', {timeZone:'Asia/Seoul', hour:'2-digit', minute:'2-digit', hour12:false});
const headFormat = new Intl.DateTimeFormat('ko-KR', {timeZone:'UTC', month:'long', day:'numeric', weekday:'short'});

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
export function dayHeading(day, today) {
  const label = headFormat.format(new Date(day + 'T00:00:00Z'));
  if (day === today) return '오늘 · ' + label;
  if (day === addDays(today, -1)) return '어제 · ' + label;
  return (day.slice(0, 4) !== today.slice(0, 4) ? day.slice(0, 4) + '년 ' : '') + label;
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

export function purchaseTitle(p) {
  const line = p?.lines?.find(l => !l.cancelled) ?? p?.lines?.[0];
  const canon = p?.members?.find(m => m.canonical) ?? p?.members?.[0];
  const who = canon?.seller || canon?.platform || recordLabel(canon);
  if (!line) return who || '이름 없는 구매';
  const more = (p.lines?.length ?? 1) - 1;
  return line.name + (more > 0 ? ` 외 ${more}개` : '');
}

export function paymentText(row) {
  const what = row.direction === 'refund' ? '환불' : row.direction === 'points' ? '포인트' : (row.method || '결제');
  const inst = row.installment > 1 ? ` ${row.installment}개월` : '';
  return `${row.day ?? ''} ${what}${inst} ${money(row.amount, row.currency)}`.trim();
}

// 날짜별로 묶기(이미 최신 순으로 온다).
export function groupByDay(purchases) {
  const out = [];
  for (const p of purchases) {
    const last = out[out.length - 1];
    if (last && last.day === p.day) last.purchases.push(p);
    else out.push({day: p.day, purchases: [p]});
  }
  return out;
}

// 이 기록에 할 수 있는 일: 맞음(추정 연결 확정), 떼기, 되돌리기(사람 결정 지우고 자동으로).
export function memberActions(purchase, member) {
  const many = (purchase?.members?.length ?? 0) > 1;
  const out = [];
  if (many && member.estimated) out.push('confirm');
  if (many) out.push('detach');
  if (member.manual) out.push('reset');
  return out;
}
