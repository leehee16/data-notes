import {
  SOURCES, SOURCE_LABEL, WAREHOUSE_SOURCES, addDays, amountLabel, countBySource, dayHeading, fromClipboard,
  fromDrafts, fromParcels, fromTracker, fromWarehouse, groupByDay, kindLabel, kstDay, mergeEvents, originLabel,
  sortEvents, timeLabel,
} from './timeline-events.js';
import { card, controls, filter, page, pageHead, sorter, status as statusLine, summary as summaryLine } from '../../design/ui.js';
import {createNotice} from '../../design/notice.js';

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
  let parcels = null, trackers = null, trackerItems = null;

  const root = page({className:'timeline-view'});
  const head = pageHead('타임라인');
  const frame = card(null, {className:'timeline-card'});
  let month = ''; // 달로 이동한 값(YYYY-MM)
  const summary = summaryLine();
  const picks = filter({onReset:() => resetFilters()});
  const order = sorter([['newest','최신순'], ['oldest','오래된순']], {value:newestFirst ? 'newest' : 'oldest'});
  const jump = el('input', null, 'control');
  jump.type = 'month';
  jump.max = today.slice(0, 7);
  jump.setAttribute('aria-label', '달로 이동');
  const status = statusLine();
  const notice = createNotice(root);
  const earlier = button('이전 30일 더 보기', 'button timeline-more');
  const later = button('이후 30일 더 보기', 'button timeline-more');
  const list = el('ol', null, 'timeline');
  list.setAttribute('aria-label', '날짜별 기록');
  frame.append(controls(summary, picks.element, order.element), status.element, later, list, earlier);
  root.append(head.element, frame);

  function renderFilters(shownCount) {
    const counts = countBySource(events);
    const waiting = key => WAREHOUSE_SOURCES.includes(key) && warehouse !== 'ok' && warehouse !== 'unknown';
    picks.set([
      {label:'종류', multi:true, active:hidden.size > 0,
        options:SOURCES.map(([key, label]) => ({value:key, label:label + (waiting(key) ? ' · 연결 전' : ' ' + (counts.get(key) ?? 0)), pressed:!hidden.has(key) && !waiting(key), disabled:waiting(key)})),
        onPick:key => {
          if (hidden.has(key)) hidden.delete(key); else hidden.add(key);
          store(hiddenKey, [...hidden]);
          render();
        }},
      {label:'달', node:jump, active:Boolean(month)},
    ]);
    const usable = SOURCES.filter(([key]) => !waiting(key));
    const narrowed = [month && `${Number(month.slice(0, 4))}년 ${Number(month.slice(5))}월`,
      hidden.size && `종류 ${usable.filter(([key]) => !hidden.has(key)).length}/${usable.length}`].filter(Boolean);
    summary.textContent = `${shownCount}건 · ${narrowed.join(' · ') || '전체'}`;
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
    body.append(el('p', [...new Set(meta)].join(' · '), 'timeline-meta'));
    const heading = el('p', null, 'timeline-title');
    if (e.href) {
      const a = el('a', e.title);
      a.href = e.href;
      heading.append(a);
    } else heading.textContent = e.title;
    body.append(heading);
    const extra = [e.detail, amountLabel(e.amount, e.currency)].filter(Boolean);
    if (e.ref?.estimated) extra.push('날짜 추정');
    if (extra.length) body.append(el('p', extra.join(' · '), 'timeline-detail'));
    item.append(el('span', null, 'ui-dot timeline-dot'), time, body);
    return item;
  }

  function render({keepScroll = null} = {}) {
    head.setNote(from + ' ~ ' + addDays(to, -1) + ' · KST');
    const visible = sortEvents(events.filter(e => !hidden.has(e.source)), newestFirst);
    const groups = groupByDay(visible);
    renderFilters(visible.length);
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
    // 필터·정렬 줄은 그대로 두고(열린 필터 판이 닫히지 않게) 더 보기 버튼 위치만 정렬에 맞춘다
    if (list.previousElementSibling !== top) list.before(top);
    if (list.nextElementSibling !== bottom) list.after(bottom);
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
      client.from('tracker_entries_v2').select('id,tracker_id,category_id,record_date,occurred_at')
        .gte('record_date', f).lt('record_date', t).limit(2000).abortSignal(signal).then(check),
    ]);
    parcels ??= await client.from('parcel_lookups').select('id,number,candidates,selected_key,deleted_at')
      .is('deleted_at', null).order('created_at', {ascending:false}).limit(200).abortSignal(signal).then(check);
    trackers ??= await client.from('trackers').select('id,name').abortSignal(signal).then(check);
    trackerItems ??= await client.from('tracker_categories').select('id,name').abortSignal(signal).then(check);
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
      ...fromTracker(entries, trackers, trackerItems), ...fromParcels(parcels).filter(inWindow),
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
      // 네트워크 오류는 연결 전(404)과 달리 다음 조회에서 다시 시도한다.
      warehouse = 'failed';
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
    status.set('');
    notice.busy(f + ' ~ ' + addDays(t, -1) + ' 기록을 읽는 중…');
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
      const failed = apps.failed || dw.failed || warehouse === 'failed';
      status.set(failed ? '' : notes.join(' '));
      if (failed) notice.bad(notes.join(' ')); else notice.clear();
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
  order.select.onchange = () => {
    newestFirst = order.select.value === 'newest';
    store(orderKey, newestFirst);
    render();
  };
  function showMonth(value) {
    month = value;
    jump.value = value;
    if (value) {
      from = value + '-01';
      const [y, m] = value.split('-').map(Number);
      to = new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 10);
      if (to > addDays(today, 1)) to = addDays(today, 1);
    } else {
      from = addDays(today, -(WINDOW_DAYS - 1));
      to = addDays(today, 1);
    }
    void load(from, to, {replace:true}).then(() => root.scrollIntoView({block:'start'}));
  }
  jump.onchange = () => {
    if (busy || !/^\d{4}-\d{2}$/.test(jump.value)) return;
    showMonth(jump.value);
  };
  function resetFilters() {
    hidden.clear();
    store(hiddenKey, []);
    if (month && !busy) showMonth(''); else render();
  }

  render();
  void load(from, to, {replace:true}).then(() => {
    // 오래된 순이면 처음엔 가장 최근(맨 아래)이 보이게 한다
    if (!newestFirst && !signal.aborted) list.lastElementChild?.scrollIntoView({block:'end'});
  });
  return {element:root, dispose() { controller.abort(); }};
}
