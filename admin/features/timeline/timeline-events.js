// 타임라인 공통 이벤트 모양과 출처별 변환.
// 화면(timeline.js)과 테스트가 함께 쓴다. DOM이나 Supabase에 의존하지 않는다.
//
// TimelineEvent
//   id         출처 안에서 고유한 문자열 (source:kind:key)
//   at         정확한 시각(ISO) 또는 null
//   day        KST 날짜 'YYYY-MM-DD' (정렬과 날짜 머리말 기준)
//   precision  'minute' | 'day' | 'month' | 'year'
//   source     필터 묶음 (SOURCES의 키)
//   kind       출처 안의 종류
//   origin     어디서 온 기록인지 (쿠팡, 네이버페이, 클립보드 …)
//   title, detail, amount, currency
//   href       작업공간 안에서 열 곳 (없으면 null)
//   ref        원본 위치 {table, key}. 나중에 '내 물건'·네이버 메일 파싱 같은 출처가 같은 ref로 붙는다
//
// 새 출처는 이 모양으로 바꾸는 함수 하나와 SOURCES 한 줄을 더하면 된다.
// hojin-dw 쪽 출처는 timeline_gold.list_events(SQL)가 같은 모양으로 돌려준다.

export const SOURCES = [
  ['order', '주문·결제'],
  ['delivery', '배송'],
  ['life', '생활 기록'],
  ['mail', '메일'],
  ['thing', '물건 기록'],
  ['manual_order', '직접 등록한 주문'],
  ['clipboard', '클립보드'],
  ['tracker', '기록 잔디'],
  ['note', '글'],
];
export const SOURCE_LABEL = new Map(SOURCES);
// 창고(hojin-dw)에서만 오는 묶음
export const WAREHOUSE_SOURCES = ['order', 'delivery', 'life', 'mail'];

const ORIGIN_LABEL = {
  coupang:'쿠팡', coupang_eats:'쿠팡이츠', coupang_wow:'쿠팡 와우', naverpay:'네이버페이',
  naver_series:'네이버 시리즈', naver_serieson:'네이버 시리즈온', naver_webtoon:'네이버 웹툰', naver_plus:'네이버플러스',
  neople:'네오플', aladin:'알라딘', cgv:'CGV', lotte_cinema:'롯데시네마', kream:'KREAM', apple_store:'Apple Store',
  ssg:'SSG', '11st':'11번가', tving:'티빙', uniqlo:'유니클로', kyobo:'교보문고', fastcampus:'패스트캠퍼스',
  tada:'타다', casetify:'케이스티파이', 'personal-timeline':'내 기록', clipboard:'클립보드',
};
export const originLabel = origin => ORIGIN_LABEL[origin] ?? (origin || '');

const KIND_LABEL = {
  ordered:'주문', delivered:'배송 완료', shipped:'발송', cancelled:'주문 취소', cancel_requested:'취소 요청',
  cancel_withdrawn:'취소 철회', payment_cancel:'결제 취소', payment_partial_cancel:'부분 취소',
  purchase_confirmed:'구매 확정', auto_purchase_confirmed:'자동 구매 확정', purchase_confirm_requested:'구매 확정 요청',
  returned:'반품', return_requested:'반품 요청', exchange:'교환', delivery_tomorrow:'내일 도착 예정',
  delivery_scheduled:'도착 예정', shipping_delayed:'배송 지연', autopay_registered:'자동결제 등록',
  autopay_cancelled:'자동결제 해지', autocharge_changed:'자동충전 변경', reservation_cancelled:'예약 취소',
  action:'한 일', result:'결과', event:'일어난 일',
  alert:'확인 필요', transaction:'거래', account_notice:'계정 알림', job_posting:'채용',
  thing_record:'물건 기록', entered:'등록', clip:'저장', archived:'보관', tracker_entry:'기록', draft:'초안 작성', post_view:'읽음 처리', published:'글 공개',
};
export const kindLabel = kind => KIND_LABEL[kind] ?? kind;

const dayFormat = new Intl.DateTimeFormat('sv-SE', {timeZone:'Asia/Seoul'});
const timeFormat = new Intl.DateTimeFormat('ko-KR', {timeZone:'Asia/Seoul', hour:'2-digit', minute:'2-digit', hourCycle:'h23'});
const headFormat = new Intl.DateTimeFormat('ko-KR', {timeZone:'UTC', year:'numeric', month:'long', day:'numeric', weekday:'short'});

export function kstDay(at) {
  const t = Date.parse(at);
  return Number.isFinite(t) ? dayFormat.format(new Date(t)) : null;
}
export function kstTime(at) {
  const t = Date.parse(at);
  return Number.isFinite(t) ? timeFormat.format(new Date(t)) : '';
}
export function addDays(day, n) {
  const t = Date.parse(day + 'T00:00:00Z') + n * 86400000;
  return new Date(t).toISOString().slice(0, 10);
}
// 날짜 머리말. 월·연도까지만 아는 기록은 'YYYY-MM' 'YYYY' 묶음으로 따로 보인다.
export function groupKey(event) {
  if (event.precision === 'year') return event.day.slice(0, 4);
  if (event.precision === 'month') return event.day.slice(0, 7);
  return event.day;
}
export function dayHeading(day, today) {
  if (/^\d{4}$/.test(day)) return day + '년 중 (날짜 모름)';
  if (/^\d{4}-\d{2}$/.test(day)) return day.slice(0, 4) + '년 ' + Number(day.slice(5)) + '월 중 (날짜 모름)';
  const label = headFormat.format(new Date(day + 'T00:00:00Z'));
  if (day === today) return '오늘 · ' + label;
  if (day === addDays(today, -1)) return '어제 · ' + label;
  return label;
}
// 시각 칸에 쓸 짧은 글. 시각이 없는 기록은 정밀도를 밝힌다.
export function timeLabel(event) {
  if (event.at && event.precision === 'minute') return kstTime(event.at);
  if (event.precision === 'month' || event.precision === 'year') return '';
  return '시각 없음';
}

function make(event) {
  const day = event.day ?? kstDay(event.at);
  if (!day || !event.id || !event.title) return null;
  return {actor:'unknown', mode:'unknown', at:null, precision:event.at ? 'minute' : 'day', detail:null, amount:null, currency:null, href:null, ref:null, ...event, day};
}
const firstLine = text => String(text ?? '').split(/\r?\n/).map(s => s.trim()).find(Boolean)?.slice(0, 140) ?? '';

// 창고(SQL)에서 온 줄: 모양이 이미 같다. 날짜와 숫자만 다듬는다.
export function fromWarehouse(row) {
  return make({
    id:row.id, mode:'auto', at:row.at, day:typeof row.day === 'string' ? row.day.slice(0, 10) : null,
    precision:row.precision || (row.at ? 'minute' : 'day'), source:row.source, kind:row.kind, origin:row.origin,
    title:row.title, detail:row.detail, amount:row.amount == null ? null : Number(row.amount), currency:row.currency,
    ref:row.ref ?? null,
  });
}

// 물건에 붙인 직접 기록. 이전 자료와 다른 행위자가 있는 사실은 구분한다.
export function fromThings(rows = []) {
  return rows.map(r => {
    const at = r.date?.includes('T') ? r.date : null;
    const by = r.condition?.by;
    return make({
      id:'thing:thing_record:' + r.fact_id, at, day:at ? kstDay(at) : r.date_lo,
      precision:at ? 'minute' : r.date_precision, source:'thing', kind:'thing_record',
      actor:!by || by === 'hojin' ? 'mine' : by === 'unknown' ? 'unknown' : 'other',
      mode:r.life_event_id === null && !r.type && !by ? 'manual' : 'unknown',
      title:r.object?.name || r.result || '물건에 남긴 기록', href:'/things/',
      ref:{table:'life.fact', key:r.fact_id, estimated:r.date_estimated},
    });
  }).filter(Boolean);
}

// 입력 시각과 실제 구매일을 섞지 않는다.
export function fromManualOrders(rows = []) {
  return rows.map(r => make({
    id:'manual_order:entered:' + r.manual_order_id, at:r.entered_at,
    source:'manual_order', kind:'entered', origin:r.store, actor:'mine', mode:'manual',
    title:r.product_name, detail:'구매일 ' + r.ordered_on, amount:r.amount, currency:'KRW',
    href:'/purchases/?order=manual-' + encodeURIComponent(r.manual_order_id),
    ref:{table:'purchase.manual_order', key:r.manual_order_id},
  })).filter(Boolean);
}

const clipMode = item => ['desktop_web', 'mobile_web'].includes(item.source) ? 'manual' : 'unknown';

// 클립보드: 지금 목록의 항목(휴지통 제외)과 보관함 항목. 보관함에 있는 원래 항목은 한 번만 센다.
export function fromClipboard(items = [], archived = [], insights = new Map()) {
  const archivedIds = new Set(archived.map(a => a.clipboard_item_id).filter(Boolean));
  const events = [];
  for (const item of items) {
    if (item.deleted_at || archivedIds.has(item.id)) continue;
    const insight = insights.get(item.id);
    events.push(make({id:'clipboard:clip:' + item.id, at:item.created_at, source:'clipboard', actor:'mine', mode:clipMode(item), kind:'clip', origin:'clipboard',
      title:insight?.title || firstLine(item.content) || (item.file_path ? '첨부 파일' : ''), detail:insight?.summary || null, href:'/clipboard/',
      ref:{table:'clipboard.items', key:item.id}}));
  }
  for (const item of archived) {
    if (item.deleted_at) continue;
    events.push(make({id:'clipboard:archived:' + item.id, at:item.created_at, source:'clipboard', actor:'mine', mode:clipMode(item), kind:'archived', origin:'clipboard',
      title:firstLine(item.content) || (item.file_path ? '첨부 파일' : ''), detail:null, href:'/clipboard/',
      ref:{table:'clipboard.archive', key:item.id}}));
  }
  return events.filter(Boolean);
}

// 기록 잔디: 남긴 기록 하나가 이벤트 하나. 제목은 체크한 항목(tracker_categories) 이름, 항목이 없는 이전 기록은 카테고리 이름.
export function fromTracker(entries = [], trackers = [], categories = []) {
  const names = new Map(trackers.map(t => [t.id, t.name]));
  const itemNames = new Map(categories.map(c => [c.id, c.name]));
  return entries.map(e => make({id:'tracker:tracker_entry:' + e.id, at:e.occurred_at ?? null,
    day:e.occurred_at ? kstDay(e.occurred_at) : e.record_date, precision:e.occurred_at ? 'minute' : 'day',
    source:'tracker', kind:'tracker_entry', origin:'기록 잔디', actor:'mine',
    mode:e.source_id === null ? 'manual' : e.source_id ? 'auto' : 'unknown',
    estimated:Boolean(e.occurred_at && e.occurred_at_estimated),
    topicId:e.category_id ?? null, sourceId:e.source_id ?? null,
    title:(e.category_id && itemNames.get(e.category_id)) || names.get(e.tracker_id) || '기록',
    href:'/trackers/?tracker=' + encodeURIComponent(e.tracker_id) +
      (e.category_id ? '&topic=' + encodeURIComponent(e.category_id) + '&date=' + encodeURIComponent(e.record_date) : ''),
    ref:{table:'tracker.entries', key:e.id}})).filter(Boolean);
}

// 글의 소유자(author_id)는 작업공간이다. 쓴 사람은 writer로만 가른다.
export function fromDrafts(rows = [], kind = 'draft') {
  return rows.filter(r => !r.trashed_at && !r.is_planned).map(r => make({
    id:'note:' + kind + ':' + r.id, at:kind === 'draft' ? r.created_at : r.publications?.published_at,
    source:'note', kind, actor:!r.writer ? 'unknown' : r.writer === 'hojin' ? 'mine' : 'other',
    origin:r.writers?.name || r.writer || '작업공간', title:r.title || '제목 없는 초안',
    detail:r.categories?.name ?? r.category ?? null, href:'/editor/',
    ref:{table:'blog.drafts', key:r.id},
  })).filter(Boolean);
}

// '모두 읽음'도 같은 표에 남는다. 글쓴이는 읽음 처리의 주체가 아니다.
export function fromInbox(rows = []) {
  return rows.map(r => make({
    id:'note:post_view:' + r.id, at:r.viewed_at, source:'note', kind:'post_view',
    actor:'mine', mode:'manual', origin:'수신함', title:r.title || '제목 없는 초안',
    detail:r.writer_name ? '쓴 사람 · ' + r.writer_name : null, href:'/editor/',
    ref:{table:'blog.inbox_views', key:'post:' + r.id},
  })).filter(Boolean);
}

export function sortEvents(events, newestFirst = false) {
  // 월·연도만 아는 기록은 그 달·해의 맨 앞, 시각 없는 기록은 그날의 맨 앞에 둔다
  const rank = {year:'0', month:'1'};
  const key = e => e.day + ' ' + (rank[e.precision] ?? '2') + ' ' + (e.at ? new Date(e.at).toISOString() : '') + ' ' + e.id;
  const sorted = [...events].sort((a, b) => key(a).localeCompare(key(b)));
  return newestFirst ? sorted.reverse() : sorted;
}
// 같은 id는 하나만 남긴다 (창 두 개가 겹쳐 읽혔을 때)
export function mergeEvents(...lists) {
  const byId = new Map();
  for (const list of lists) for (const e of list) if (e) byId.set(e.id, e);
  return [...byId.values()];
}
export function groupByDay(events) {
  const groups = [];
  for (const e of events) {
    const key = groupKey(e);
    const last = groups[groups.length - 1];
    if (last?.day === key) last.events.push(e);
    else groups.push({day:key, events:[e]});
  }
  return groups;
}
export function countBySource(events) {
  const counts = new Map();
  for (const e of events) counts.set(e.source, (counts.get(e.source) ?? 0) + 1);
  return counts;
}
