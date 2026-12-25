import {matchesWords, searchWords} from '../../search.js';
// 물건 화면의 계산만 모은 곳(브라우저와 node 시험에서 같이 씀).
// 자료: 제품(product) ─ 산 기록(line) ─ 물건(thing). 물건은 실제로 있는 것 하나라 2개를 샀으면 둘이다.

// 소유: 저장하는 말은 있음/없음. 비어 있으면 아직 안 정한 후보.
export const OWNERSHIP = {have:'있음', gone:'없음'};
// 제품의 구분. 남는 물건만 물건이 된다.
export const LASTING = '남는 물건', CONSUMABLE = '소모품', NOT_THING = '물건 아님';
export const KINDS = [LASTING, CONSUMABLE, NOT_THING];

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

// 받은 자료를 이어 붙인다: 제품에 산 기록, 물건에 제품과 산 기록(몇 개 중 몇 번째인지까지).
export function connect({products = [], lines = [], things = []} = {}) {
  const productById = new Map(products.map(p => [p.id, {...p, lines:[]}]));
  const lineById = new Map(lines.map(line => [line.id, line]));
  for (const line of lines) productById.get(line.product)?.lines.push(line);
  for (const p of productById.values()) p.lines = newestFirst(p.lines);
  return {
    products:[...productById.values()],
    things:things.map(thing => {
      const own = newestFirst(thing.lines.filter(l => lineById.has(l.id)).map(l => ({...lineById.get(l.id), unit:l.unit, of:l.of})));
      return {...thing, lines:own, product:productById.get(thing.product) ?? null}; // 직접 등록한 물건은 산 기록이 없다
    }).sort((a, b) => String(a.lines[0]?.id).localeCompare(String(b.lines[0]?.id)) || (a.lines[0]?.unit ?? 0) - (b.lines[0]?.unit ?? 0)), // 한 번에 산 것은 첫째부터
  };
}

// 물건이 들어갈 탭. 소모품이나 물건 아님이 되면(저장 중에도) 목록에서 빠지고, 구분을 아직 모르면 제품 카드가 먼저 묻는다.
export function thingTab(thing) {
  if (thing.product?.kind === CONSUMABLE || thing.product?.kind === NOT_THING) return null;
  if (thing.ownership) return thing.ownership === OWNERSHIP.have ? 'have' : 'gone';
  return thing.product?.kind == null && thing.product?.lines.length ? null : 'pending';
}
// 제품째로 보이는 탭: 구분을 아직 모르면 후보, 물건이 아니면 인식하지 않음.
export function productTab(product) {
  if (!product.lines.length) return null;
  return product.kind === NOT_THING ? 'ignored' : product.kind == null ? 'pending' : null;
}

// 후보는 같은 제품끼리 한 묶음. 제품을 모르면 따로.
export function groupByProduct(things) {
  const groups = new Map();
  for (const thing of things) {
    const key = thing.product?.id ?? thing.id;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(thing);
  }
  return [...groups.values()];
}

// 물건 하나에 든 개수. 많이 산 것(예: 70개)은 묶음 하나로 둔다.
const pieces = thing => thing.bought ?? 1;
// 물건 하나의 값(원). 묶음은 1개 값에 산 개수를 곱한다. 모르면 null.
export const thingPrice = thing => thing.price == null ? null : Number(thing.price) * pieces(thing);
function priceText(things) {
  const known = things.map(thingPrice).filter(v => v != null);
  if (!known.length) return '';
  // 어림 환율로 바꿨거나, 원 단위로 맞춘 1개 값을 곱한 값
  const guess = things.some(t => t.bought || t.lines.some(l => l.currency && l.currency !== 'KRW'));
  return (known.length < things.length ? '확인된 것만 ' : '') + (guess ? '약 ' : '') + money(known.reduce((a, b) => a + b, 0));
}
function countText(things) {
  const count = things.reduce((sum, t) => sum + pieces(t), 0);
  if (count > 1) return `${count}개`;
  const [line, ...rest] = things[0].lines;
  return line?.of > 1 && !rest.length ? `${line.of}개 중 ${line.unit}번째` : '';
}

const unique = list => [...new Set(list.filter(Boolean))];
const newestFirst = lines => sortByTime(lines, l => l.ordered_at);
// 물건 여럿이 같은 산 기록에서 나왔으면 산 기록은 한 번만.
export const linesOf = things => newestFirst([...new Map(things.flatMap(t => t.lines).map(l => [l.id, l])).values()]);

// 산 기록 묶음의 날짜 칸: "2026-01-01 ~ 2026-03-01 · 3번"
function orderedText(lines) {
  const days = lines.map(l => kstDay(l.ordered_at)).filter(Boolean).sort();
  const orders = new Set(lines.map(l => l.platform + l.order_no)).size;
  if (!days.length) return '';
  if (orders < 2) return days.at(-1);
  return `${days[0] === days.at(-1) ? days[0] : `${days[0]} ~ ${days.at(-1)}`} · ${orders}번`;
}
const deliveredText = lines => kstDay(sortByTime(lines.filter(l => l.delivered_at), l => l.delivered_at)[0]?.delivered_at);
// 옵션마다 개수: [[옵션, 수량]] → "M ×2 · L"
function optionText(pairs) {
  const count = new Map();
  for (const [option, n] of pairs) {
    const text = String(option ?? '').trim();
    if (text) count.set(text, (count.get(text) ?? 0) + n);
  }
  return [...count].map(([text, n]) => n > 1 ? `${text} ×${n}` : text).join(' · ');
}

// 물건 카드의 정보 칸 [이름, 값]. 물건 하나 또는 같은 제품 묶음. 빈 값은 화면이 뺀다.
export function thingFacts(things) {
  const lines = linesOf(things);
  return [
    ['종류', unique(things.map(t => t.price_class)).join(' · ')],
    ['수량', countText(things)],
    ['금액', priceText(things)],
    ['주문한 날', orderedText(lines)],
    ['받은 날', deliveredText(lines)],
    ['옵션', things.length > 1 ? optionText(things.map(t => [t.lines[0]?.option, pieces(t)])) : unique(lines.map(l => l.option)).join(' · ')],
  ];
}
// 제품 카드(구분을 고르는 카드)의 정보 칸. 산 기록 그대로 더하고, 물건이 있으면 개수는 물건으로 센다.
export function productFacts(product, things = []) {
  const {lines} = product;
  const quantity = things.length ? things.reduce((sum, t) => sum + pieces(t), 0) : lines.reduce((sum, l) => sum + (l.quantity ?? 1), 0);
  const known = lines.filter(l => l.amount != null), currencies = unique(lines.map(l => l.currency));
  return [
    ['수량', quantity > 1 ? `${quantity}개` : ''],
    ['금액', known.length && currencies.length === 1
      ? (known.length < lines.length ? '확인된 것만 ' : '') + money(known.reduce((sum, l) => sum + Number(l.amount), 0), currencies[0]) : ''],
    ['주문한 날', orderedText(lines)],
    ['받은 날', deliveredText(lines)],
    ['옵션', optionText(lines.map(l => [l.option, l.quantity ?? 1]))],
  ];
}

// 산 기록이 어디서 왔는지: 쇼핑몰 이름 + 받은 방식(주문 내역 / 주문 메일 / 주문 파일).
export const PLATFORM_LABEL = new Map([
  ['coupang', '쿠팡'], ['naverpay', '네이버페이'], ['aladin', '알라딘'], ['taobao', '타오바오'], ['aliexpress', '알리익스프레스'], ['ssg', 'SSG'],
  ['applestore', 'Apple Store'], ['apple', 'App Store'], ['cafe24', '카페24'], ['shopify', 'Shopify'], ['cgv', 'CGV'], ['fastcampus', '패스트캠퍼스'],
]);
const platformName = platform => PLATFORM_LABEL.get(platform) ?? platform ?? '';
export const lineLabel = line => [platformName(line.platform), line.received_by].filter(Boolean).join(' ');
// 필터의 출처: 자료에 있는 쇼핑몰만, 산 기록이 많은 순.
export function platformChoices(lines) {
  const count = new Map();
  for (const {platform} of lines) count.set(platform, (count.get(platform) ?? 0) + 1);
  return [...count].sort((a, b) => b[1] - a[1] || platformName(a[0]).localeCompare(platformName(b[0]), 'ko')).map(([value]) => [value, platformName(value)]);
}
// 산 기록 한 줄의 [이름, 값]. 빈 값은 뺀다.
export function lineFacts(line) {
  return [
    ['받은 곳', lineLabel(line)],
    ['상품명', line.name],
    ['옵션', line.option],
    ['판매자', line.seller],
    ['주문한 날', kstDay(line.ordered_at)],
    ['받은 날', kstDay(line.delivered_at)],
    ['수량', line.quantity > 1 ? String(line.quantity) : ''],
    ['금액', money(line.amount, line.currency)],
    ['상태', line.status],
    ['주문 번호', line.order_no],
  ].filter(([, v]) => v != null && String(v).trim() !== '');
}

// 찾기: 제품 이름, 산 기록의 상품명과 옵션(이전 구매 포함), 쇼핑몰 이름.
export function matches(name, lines, query, platform = 'all') {
  if (platform !== 'all' && !lines.some(l => l.platform === platform)) return false;
  return matchesWords([name, ...lines.flatMap(l => [l.name, l.option, l.platform, platformName(l.platform)])], searchWords(query));
}

// 시간순 정렬: newest(최신순) / oldest(오래된 순). 날짜 없는 것은 늘 맨 뒤.
export const SORTS = [['newest', '최신순'], ['oldest', '오래된순']];
export function sortByTime(list, timeOf, order = 'newest') {
  const t = x => { const v = Date.parse(timeOf(x) ?? ''); return Number.isFinite(v) ? v : null; };
  return [...list].sort((a, b) => {
    const ta = t(a), tb = t(b);
    if (ta === null || tb === null) return (ta === null) - (tb === null);
    return order === 'oldest' ? ta - tb : tb - ta;
  });
}
