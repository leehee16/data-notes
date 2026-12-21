import {
  SOURCES, SOURCE_LABEL, WAREHOUSE_SOURCES, addDays, amountLabel, countBySource, dayHeading, fromClipboard,
  fromDrafts, fromParcels, fromTracker, fromWarehouse, groupByDay, kindLabel, kstDay, mergeEvents, originLabel,
  sortEvents, timeLabel,
} from './timeline-events.js';

// hojin-dw의 읽기 창구. 배포 전이면 404가 오고, 화면은 작업공간 출처만 보여 준다.
const WAREHOUSE_URL = 'https://fdlkifewgzkaadplfxmp.supabase.co/functions/v1/timeline-events';
const WINDOW_DAYS = 30;
// v2: 기본이 최신 순(맨 위가 최신)으로 바뀌어서 예전 저장값은 읽지 않는다
const orderKey = 'data-notes-timeline-order-v2';
const hiddenKey = 'data-notes-timeline-hidden';

function el(tag, text, className) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}
function button(text, className = 'button') {
  const b = el('button', text, className);
  b.type = 'button';
  return b;
}
function stored(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
}
function store(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch {}
}
const startOf = day => day + 'T00:00:00+09:00';

export function mountTimeline(client) {
  const controller = new AbortController();
  const signal = controller.signal;
  const today = kstDay(new Date().toISOString());
  let from = addDays(today, -(WINDOW_DAYS - 1));
  let to = addDays(today, 1);
  let events = [];
  let newestFirst = stored(orderKey, true) !== false;
  const hidden = new Set(stored(hiddenKey, []).filter(s => SOURCE_LABEL.has(s)));
  let warehouse = 'unknown'; // unknown | ok | missing | failed
  let busy = false;
  let parcels = null, trackers = null;

  const root = el('section', null, 'timeline-view workspace-section');
  const head = el('div', null, 'timeline-head');
  const title = el('h1', '타임라인');
  const range = el('p', null, 'timeline-range');
  head.append(title, range);
  const tools = el('div', null, 'timeline-tools');
  const order = button('');
  const recent = button('최근 30일');
  const jumpLabel = el('label', null, 'timeline-jump');
  jumpLabel.append(el('span', '월 이동'));
  const jump = el('input', null, 'control');
  jump.type = 'month';
  jump.max = today.slice(0, 7);
  jump.setAttribute('aria-label', '월 이동');
  jumpLabel.append(jump);
  tools.append(jumpLabel, recent, order);
  const filterPanel = el('details', null, 'timeline-filter-panel');
  const filterSummary = el('summary', '기록 종류');
  const filterCount = el('span', null, 'timeline-filter-count');
  filterSummary.append(filterCount);
  const filters = el('div', null, 'timeline-filters');
  filters.setAttribute('role', 'group');
  filters.setAttribute('aria-label', '기록 종류');
  filterPanel.append(filterSummary, filters);
  head.append(tools, filterPanel);

  const status = el('p', null, 'status timeline-status');
  status.setAttribute('role', 'status');
  const earlier = button('이전 30일 더 보기', 'button timeline-more');
  const later = button('이후 30일 더 보기', 'button timeline-more');
  const list = el('ol', null, 'timeline');
  list.setAttribute('aria-label', '날짜별 기록');
  const topSlot = el('div');
  const bottomSlot = el('div');
  root.append(head, status, topSlot, list, bottomSlot);

  const sourceChips = SOURCES.map(([key, label]) => {
    const chip = button('', 'chip timeline-chip');
    chip.dataset.source = key;
    const caption = el('span');
    chip.append(el('span', null, 'timeline-dot'), caption);
    chip.onclick = () => {
      if (hidden.has(key)) hidden.delete(key); else hidden.add(key);
      store(hiddenKey, [...hidden]);
      render();
    };
    filters.append(chip);
    return {key, label, chip, caption};
  });

  function renderFilters() {
    const counts = countBySource(events);
    filterCount.textContent = (SOURCES.length - hidden.size) + '/' + SOURCES.length + ' 선택';
    for (const {key, label, chip, caption} of sourceChips) {
      const waiting = WAREHOUSE_SOURCES.includes(key) && warehouse !== 'ok' && warehouse !== 'unknown';
      caption.textContent = label + (waiting ? (warehouse === 'missing' ? ' · 연결 전' : ' · 읽기 실패') : ' ' + (counts.get(key) ?? 0));
      chip.setAttribute('aria-pressed', String(!hidden.has(key)));
      chip.disabled = waiting;
    }
  }

  function renderEvent(e) {
    const item = el('li', null, 'timeline-event');
    item.dataset.source = e.source;
    const time = el('span', timeLabel(e), 'timeline-time');
    if (e.at && e.precision === 'minute') {
      const t = el('time', time.textContent);
      t.dateTime = e.at;
      time.replaceChildren(t);
    }
    const body = el('div', null, 'timeline-body');
    const meta = [SOURCE_LABEL.get(e.source), originLabel(e.origin), kindLabel(e.kind)].filter(Boolean);
    const heading = el('p', null, 'timeline-title');
    if (e.href) {
      const a = el('a', e.title);
      a.href = e.href;
      heading.append(a);
    } else heading.textContent = e.title;
    body.append(heading);
    body.append(el('p', [...new Set(meta)].join(' · '), 'timeline-meta'));
    const extra = [e.detail, amountLabel(e.amount, e.currency)].filter(Boolean);
    if (e.ref?.estimated) extra.push('날짜 추정');
    if (extra.length) body.append(el('p', extra.join(' · '), 'timeline-detail'));
    item.append(el('span', null, 'timeline-dot'), time, body);
    return item;
  }

  function render({keepScroll = null} = {}) {
    renderFilters();
    order.textContent = newestFirst ? '최신 순 ↑' : '오래된 순 ↓';
    order.setAttribute('aria-label', newestFirst ? '지금 최신 순. 오래된 순으로 바꾸기' : '지금 오래된 순. 최신 순으로 바꾸기');
    range.textContent = from + ' ~ ' + addDays(to, -1) + ' · KST';
    const visible = sortEvents(events.filter(e => !hidden.has(e.source)), newestFirst);
    const groups = groupByDay(visible);
    const before = keepScroll ? document.documentElement.scrollHeight : 0;
    const rows = groups.map(group => {
      const day = el('li', null, 'timeline-day');
      day.append(el('h2', dayHeading(group.day, today), 'timeline-date'));
      const inner = el('ol', null, 'timeline-events');
      inner.append(...group.events.map(renderEvent));
      day.append(inner);
      return day;
    });
    if (!rows.length && !busy) rows.push(el('li', hidden.size ? '고른 기록 종류에 이 기간 기록이 없습니다.' : '이 기간에 기록이 없습니다.', 'workspace-empty timeline-empty'));
    later.hidden = to > today;
    const top = newestFirst ? later : earlier;
    const bottom = newestFirst ? earlier : later;
    list.replaceChildren(...rows);
    if (topSlot.firstChild !== top) {
      topSlot.replaceChildren(top);
      bottomSlot.replaceChildren(bottom);
    }
    recent.disabled = busy || (from === addDays(today, -(WINDOW_DAYS - 1)) && to === addDays(today, 1));
    jump.disabled = busy;
    if (keepScroll === 'top') window.scrollBy(0, document.documentElement.scrollHeight - before);
  }

  async function readApps(f, t) {
    const lo = startOf(f), hi = startOf(t);
    const check = r => { if (r.error) throw r.error; return r.data ?? []; };
    const [items, archived, drafts, entries] = await Promise.all([
      client.from('clipboard_items').select('id,content,created_at,deleted_at').is('deleted_at', null)
        .gte('created_at', lo).lt('created_at', hi).order('created_at').limit(1000).abortSignal(signal).then(check),
      client.from('clipboard_archive').select('id,clipboard_item_id,content,created_at')
        .gte('created_at', lo).lt('created_at', hi).order('created_at').limit(1000).abortSignal(signal).then(check),
      client.from('blog_drafts').select('id,title,category,created_at,trashed_at').is('trashed_at', null)
        .gte('created_at', lo).lt('created_at', hi).limit(500).abortSignal(signal).then(check),
      client.from('tracker_entries_v2').select('id,tracker_id,record_date,occurred_at')
        .gte('record_date', f).lt('record_date', t).limit(2000).abortSignal(signal).then(check),
    ]);
    parcels ??= await client.from('parcel_lookups').select('id,number,candidates,selected_key,deleted_at')
      .is('deleted_at', null).order('created_at', {ascending:false}).limit(200).abortSignal(signal).then(check);
    trackers ??= await client.from('trackers').select('id,name').abortSignal(signal).then(check);
    const ids = items.map(i => i.id);
    const insights = new Map();
    if (ids.length) {
      const rows = await client.from('clipboard_item_insights').select('clipboard_item_id,title,summary,sensitivity')
        .in('clipboard_item_id', ids).abortSignal(signal).then(check);
      for (const r of rows) insights.set(r.clipboard_item_id, r);
    }
    const inWindow = e => e.day >= f && e.day < t;
    return [
      ...fromClipboard(items, archived, insights), ...fromDrafts(drafts),
      ...fromTracker(entries, trackers), ...fromParcels(parcels).filter(inWindow),
    ];
  }

  async function readWarehouse(f, t) {
    if (warehouse === 'missing') return [];
    const {data} = await client.auth.getSession();
    const token = data?.session?.access_token;
    if (!token) throw new Error('session');
    let response;
    try {
      response = await fetch(WAREHOUSE_URL, {
        method:'POST', signal, cache:'no-store',
        headers:{'Content-Type':'application/json', Authorization:'Bearer ' + token},
        body:JSON.stringify({from:f, to:t}),
      });
    } catch (error) {
      if (signal.aborted) throw error;
      warehouse = warehouse === 'ok' ? 'failed' : 'missing';
      return [];
    }
    if (response.status === 404) { warehouse = 'missing'; return []; }
    if (!response.ok) { warehouse = 'failed'; return []; }
    const body = await response.json();
    warehouse = 'ok';
    return (body.events ?? []).map(fromWarehouse).filter(Boolean);
  }

  async function load(f, t, {replace = false, keepScroll = null} = {}) {
    if (busy) return;
    busy = true;
    for (const b of [earlier, later]) { b.disabled = true; b.setAttribute('aria-busy', 'true'); }
    jump.disabled = recent.disabled = true;
    status.dataset.state = 'loading';
    status.textContent = f + ' ~ ' + addDays(t, -1) + ' 기록을 읽는 중…';
    if (replace) render();
    try {
      const [apps, dw] = await Promise.all([
        readApps(f, t).then(rows => ({rows}), () => ({rows:[], failed:true})),
        readWarehouse(f, t).then(rows => ({rows}), () => ({rows:[], failed:true})),
      ]);
      if (signal.aborted) return;
      events = replace ? mergeEvents(apps.rows, dw.rows) : mergeEvents(events, apps.rows, dw.rows);
      const notes = [];
      if (apps.failed) notes.push('작업공간 기록(클립보드·택배·기록 잔디·글)을 읽지 못했습니다.');
      if (dw.failed || warehouse === 'failed') notes.push('주문·쇼핑몰 배송·생활 기록·메일을 읽지 못했습니다.');
      if (warehouse === 'missing') notes.push('주문·쇼핑몰 배송·생활 기록·메일은 아직 연결 전이라 보이지 않습니다.');
      status.dataset.state = apps.failed || dw.failed || warehouse === 'failed' ? 'error' : '';
      status.textContent = notes.join(' ');
    } finally {
      busy = false;
      for (const b of [earlier, later]) { b.disabled = false; b.removeAttribute('aria-busy'); }
    }
    render({keepScroll});
  }

  earlier.onclick = () => {
    if (busy) return;
    const t = from;
    from = addDays(from, -WINDOW_DAYS);
    void load(from, t, {keepScroll:newestFirst ? null : 'top'});
  };
  later.onclick = () => {
    if (busy) return;
    const f = to;
    to = addDays(to, WINDOW_DAYS);
    if (to > addDays(today, 1)) to = addDays(today, 1);
    void load(f, to, {keepScroll:newestFirst ? 'top' : null});
  };
  order.onclick = () => {
    newestFirst = !newestFirst;
    store(orderKey, newestFirst);
    render();
  };
  function showPeriod(f, t) {
    from = f;
    to = t;
    void load(from, to, {replace:true}).then(() => {
      if (!signal.aborted) root.scrollIntoView({block:'start'});
    });
  }
  recent.onclick = () => {
    if (busy) return;
    jump.value = '';
    showPeriod(addDays(today, -(WINDOW_DAYS - 1)), addDays(today, 1));
  };
  jump.onchange = () => {
    if (busy || !/^\d{4}-(0[1-9]|1[0-2])$/.test(jump.value) || jump.value > jump.max) return;
    const first = jump.value + '-01';
    const [y, m] = jump.value.split('-').map(Number);
    const next = new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 10);
    showPeriod(first, next > addDays(today, 1) ? addDays(today, 1) : next);
  };

  render();
  void load(from, to, {replace:true}).then(() => {
    // 오래된 순이면 처음엔 가장 최근(맨 아래)이 보이게 한다
    if (!newestFirst && !signal.aborted) list.lastElementChild?.scrollIntoView({block:'end'});
  });
  return {element:root, dispose() { controller.abort(); }};
}
