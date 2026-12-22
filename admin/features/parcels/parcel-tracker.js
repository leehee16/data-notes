import { createRefreshButton } from '../../design/refresh-button.js';

function el(tag, text, className) {
  const n = document.createElement(tag);
  if (text != null) n.textContent = text;
  if (className) n.className = className;
  return n;
}
function button(label, onClick, className = 'button') {
  const b = el('button', label, className);
  b.type = 'button';
  if (onClick) b.addEventListener('click', onClick);
  return b;
}
function icon(className, d) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  for (const [k, v] of Object.entries({viewBox:'0 0 24 24', fill:'none', stroke:'currentColor', 'stroke-width':'2',
    'stroke-linecap':'round', 'stroke-linejoin':'round', 'aria-hidden':'true', class:className})) svg.setAttribute(k, v);
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', d);
  svg.append(path);
  return svg;
}

const kst = new Intl.DateTimeFormat('ko-KR', {timeZone:'Asia/Seoul', dateStyle:'medium', timeStyle:'short'});
const relative = new Intl.RelativeTimeFormat('ko-KR', {numeric:'auto'});
const shortDate = new Intl.DateTimeFormat('ko-KR', {month:'short', day:'numeric', timeZone:'Asia/Seoul'});
function displayTime(at) {
  if (!at) return '';
  return /^\d{4}-\d{2}-\d{2}$/.test(at) ? at : Number.isFinite(Date.parse(at)) ? kst.format(new Date(at)) : '';
}
// "방금", "5분 전", "3시간 전", "어제", 일주일이 넘으면 "12월 3일"
export function relativeTime(value, now = Date.now()) {
  const at = Date.parse(value);
  if (!Number.isFinite(at)) return '';
  const seconds = Math.round((at - now) / 1000), abs = Math.abs(seconds);
  if (abs < 60) return '방금';
  if (abs < 3600) return relative.format(Math.round(seconds / 60), 'minute');
  if (abs < 86400) return relative.format(Math.round(seconds / 3600), 'hour');
  if (abs < 7 * 86400) return relative.format(Math.round(seconds / 86400), 'day');
  return shortDate.format(new Date(at));
}

const states = {searching:'탐색 중', choose:'택배사 선택 필요', confirmed:'추적 시작 전', tracking:'배송 중', delivered:'배송 완료', closed:'추적 종료', unresolved:'미확인'};
const doneStates = new Set(['delivered', 'closed']);
const needsYou = new Set(['choose', 'confirmed']);
const terminalLabel = {returned:'반송', cancelled:'취소'};
const trashIcon = 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3';
const restoreIcon = 'M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5';
const expandIcon = 'm6 9 6 6 6-6';
const undoDelay = 5000;
// 휴지통 송장은 옮긴 지 30일 뒤 DB 예약 작업(parcel-trash-purge)이 지움
const trashDays = 30;
export function daysLeft(deletedAt, now = Date.now()) {
  return Math.ceil((Date.parse(deletedAt) + trashDays * 864e5 - now) / 864e5);
}
const columns = 'id,number,state,candidates,selected_key,last_error,created_at';

// 한 송장의 요약: 택배사, 마지막 배송 기록, 기준 시각
export function parcelSummary(row) {
  const candidates = Array.isArray(row.candidates) ? row.candidates : [];
  const selected = candidates.find(x => x.key === row.selected_key) ?? null;
  const events = [...(selected?.events ?? [])].sort((a, b) => String(b.at).localeCompare(String(a.at)));
  const last = events[0] ?? null;
  return {selected, events, last, carrier:selected?.label ?? '', at:last?.at ?? selected?.observedAt ?? row.created_at};
}

// 진행 중 / 배송 완료 / 휴지통으로 나눔 (휴지통은 옮긴 순서, 최근 것 먼저)
export function splitParcels(rows) {
  const live = rows.filter(row => !row.deleted_at);
  return {
    active:live.filter(row => !doneStates.has(row.state)),
    done:live.filter(row => doneStates.has(row.state)),
    trash:rows.filter(row => row.deleted_at).sort((a, b) => String(b.deleted_at).localeCompare(String(a.deleted_at))),
  };
}

export function mountParcelTracker(client) {
  let waiting = false, loading = false, refreshAgain = false, disposed = false;
  let mode = 'all', trashSupported = true, rows = [], signature = '', pending = null;
  const expanded = new Set(), collapsed = new Set(), hiddenIds = new Set(), swipeObservers = new Set();
  const controller = new AbortController();
  const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)');

  const root = el('section', null, 'parcel-tracker workspace-section');
  const head = el('div', null, 'parcel-head');
  const refresh = createRefreshButton('택배 목록 새로고침');
  head.append(el('h1', '택배 추적'), refresh.element);

  const form = el('form', null, 'parcel-form');
  const input = el('input', null, 'control'), check = el('input'), label = el('label', null, 'parcel-autostart'), submit = el('button', '조회', 'button');
  input.setAttribute('aria-label', '운송장번호'); input.placeholder = '운송장번호'; input.required = true; input.maxLength = 56;
  check.type = 'checkbox'; check.checked = true; label.append(check, ' 배송 완료까지 자동 추적');
  form.append(input, submit, label);

  const status = el('p', null, 'parcel-status');
  status.setAttribute('role', 'status');
  const bar = el('div', null, 'parcel-bar');
  const counts = el('span', null, 'parcel-counts');
  const views = el('div', null, 'clipboard-views parcel-views');
  const allTab = button('전체', () => changeMode('all'));
  const trashTab = button('휴지통', () => changeMode('trash'));
  allTab.setAttribute('aria-pressed', 'true'); trashTab.setAttribute('aria-pressed', 'false'); trashTab.hidden = true;
  views.append(allTab, trashTab);
  bar.append(counts, views);
  const list = el('div', null, 'parcel-list');

  const undoBar = el('div', null, 'clipboard-undo'), undoText = el('span', null, 'clipboard-undo-text');
  undoText.setAttribute('role', 'status');
  undoBar.append(undoText, button('되돌리기', () => cancelMove()));
  undoBar.hidden = true;

  root.append(head, form, status, bar, list, undoBar);

  function say(text, error = false) { status.textContent = text; status.toggleAttribute('data-error', error); }
  async function call(op) { const r = await op; if (r.error) throw r.error; return r.data; }

  // 진행 중·완료·휴지통을 따로 읽는다. 진행 중은 오래돼도 빠지지 않게 모두, 완료와 휴지통은 최근 100개씩.
  const doneList = '(' + [...doneStates].join(',') + ')';
  async function fetchRows() {
    const base = cols => client.from('parcel_lookups').select(cols);
    const newest = (query, column = 'created_at') => query.order(column, {ascending:false}).order('id', {ascending:false});
    const parts = cols => {
      const live = query => trashSupported ? query.is('deleted_at', null) : query;
      const list = [
        newest(live(base(cols)).not('state', 'in', doneList)),
        newest(live(base(cols)).in('state', [...doneStates])).limit(100),
      ];
      if (trashSupported) list.push(newest(base(cols).not('deleted_at', 'is', null), 'deleted_at').limit(100));
      return Promise.all(list.map(query => query.abortSignal(controller.signal)));
    };
    if (trashSupported) {
      const results = await parts(columns + ',deleted_at');
      const failed = results.find(r => r.error);
      if (!failed) return results.flatMap(r => r.data ?? []);
      // DB에 휴지통 열이 아직 없으면 지우기 없이 목록만 보여 줌
      if (failed.error.code !== '42703' && !/deleted_at/.test(failed.error.message ?? '')) throw failed.error;
      trashSupported = false;
    }
    const results = await parts(columns);
    const failed = results.find(r => r.error);
    if (failed) throw failed.error;
    return results.flatMap(r => r.data ?? []);
  }

  async function load(force = false) {
    if (controller.signal.aborted) return;
    if (loading) { refreshAgain = true; return; }
    loading = true;
    refresh.setBusy(true);
    try {
      rows = await fetchRows();
      if (disposed) return;
      waiting = rows.some(row => !row.deleted_at && (row.state === 'searching' || row.state === 'tracking'));
      draw(force);
    } catch {
      if (!controller.signal.aborted) say('목록을 불러오지 못했습니다. 잠시 뒤 다시 시도해 주세요.', true);
    } finally {
      loading = false;
      refresh.setBusy(false);
      if (refreshAgain) { refreshAgain = false; void load(true); }
    }
  }

  function changeMode(next) {
    if (mode === next) return;
    mode = next;
    allTab.setAttribute('aria-pressed', String(next === 'all'));
    trashTab.setAttribute('aria-pressed', String(next === 'trash'));
    draw(true);
  }

  function draw(force) {
    const visible = rows.filter(row => !hiddenIds.has(row.id));
    const {active, done, trash} = splitParcels(visible);
    trashTab.hidden = !trashSupported || (!trash.length && mode !== 'trash');
    trashTab.textContent = trash.length ? `휴지통 ${trash.length}` : '휴지통';
    counts.textContent = mode === 'trash' ? '' :
      [active.length && `진행 중 ${active.length}`, done.length && `배송 완료 ${done.length}`].filter(Boolean).join(' · ');
    const next = JSON.stringify([mode, trashSupported, visible.map(r =>
      [r.id, r.state, r.selected_key, r.last_error, r.deleted_at, parcelSummary(r).at, (r.candidates ?? []).length])]);
    if (!force && next === signature) { updateTimes(); return; }
    signature = next;
    for (const observer of swipeObservers) observer.disconnect();
    swipeObservers.clear();
    if (mode === 'trash') {
      const restoreAll = trash.length > 1 ? button('모두 되살리기', () => void restoreMany(trash), 'button parcel-restore-all') : null;
      list.replaceChildren(trash.length ? section(null, trash, restoreAll) : el('p', '휴지통이 비어 있어요.', 'workspace-empty'));
      return;
    }
    const parts = [];
    if (active.length) parts.push(section('진행 중', active));
    if (done.length) parts.push(section('배송 완료', done));
    list.replaceChildren(...(parts.length ? parts
      : [el('p', '등록한 택배가 없습니다. 운송장번호를 넣고 조회하면 여기에 나타납니다.', 'workspace-empty')]));
  }

  function section(title, items, extra) {
    const box = el('section', null, 'parcel-group');
    if (title || extra) {
      const top = el('div', null, 'parcel-group-head');
      if (title) top.append(el('h2', title));
      if (extra) top.append(extra);
      box.append(top);
    }
    const ul = el('ul', null, 'clipboard-list parcel-rows');
    ul.append(...items.map(render));
    box.append(ul);
    return box;
  }

  function updateTimes() {
    for (const t of list.querySelectorAll('time[data-relative]')) t.textContent = relativeTime(t.dataset.relative);
  }

  function render(row) {
    const {selected, events, last, carrier, at} = parcelSummary(row);
    const trashed = Boolean(row.deleted_at);
    const stamp = trashed ? row.deleted_at : at;
    const entry = el('li', null, 'clipboard-row parcel-row');
    entry.dataset.rowId = row.id;
    entry.dataset.state = row.state;
    const line = el('div', null, 'parcel-line');
    const main = el('button', null, 'parcel-main');
    main.type = 'button';
    const isOpen = expanded.has(row.id) || (!trashed && needsYou.has(row.state) && !collapsed.has(row.id));
    main.setAttribute('aria-expanded', String(isOpen));
    const title = el('span', null, 'parcel-title');
    title.append(el('span', carrier || '택배사 확인 전', 'parcel-carrier'), el('span', row.number, 'parcel-number'));
    const meta = el('span', null, 'parcel-meta');
    const pill = el('span', [states[row.state] ?? '상태 미확인', terminalLabel[selected?.status]].filter(Boolean).join(' · '), 'parcel-state');
    pill.dataset.state = row.state;
    meta.append(pill);
    const note = trashed ? '' : last?.status && last.status !== states[row.state] ? last.status : hint(row);
    if (note) meta.append(el('span', note, 'parcel-note'));
    if (stamp) {
      const when = el('time', relativeTime(stamp), 'parcel-when');
      when.dataset.relative = stamp;
      when.dateTime = stamp;
      when.title = (trashed ? '휴지통으로 옮긴 시각 ' : '') + displayTime(stamp) + ' KST';
      meta.append(when);
    }
    if (trashed) {
      const left = daysLeft(row.deleted_at);
      meta.append(el('span', left > 0 ? `${left}일 뒤 삭제` : '곧 삭제', 'parcel-note'));
    }
    main.append(title, meta, icon('parcel-chevron', expandIcon));
    line.append(main);

    const detail = el('div', null, 'parcel-detail');
    detail.hidden = !isOpen;
    main.addEventListener('click', () => {
      const open = detail.hidden;
      detail.hidden = !open;
      main.setAttribute('aria-expanded', String(open));
      if (open) { expanded.add(row.id); collapsed.delete(row.id); }
      else { expanded.delete(row.id); collapsed.add(row.id); }
    });
    fillDetail(detail, row, selected, events, trashed);

    if (trashed) {
      const back = button(null, () => void restore(row, back), 'clipboard-archive-action parcel-restore');
      back.title = '되살리기';
      back.setAttribute('aria-label', `${row.number} 되살리기`);
      back.append(icon('clipboard-archive-icon', restoreIcon));
      line.append(back);
    } else if (trashSupported) {
      // 컴퓨터: 마우스를 올리면 휴지통 아이콘 / 터치: 오른쪽으로 밀기
      const hover = el('span', null, 'clipboard-hover-actions');
      const bin = button(null, () => queueTrash(row), 'clipboard-archive-action');
      bin.title = '휴지통';
      bin.setAttribute('aria-label', `${row.number} 휴지통으로`);
      bin.append(icon('clipboard-archive-icon', trashIcon));
      hover.append(bin);
      line.append(hover);
      wrapSwipe(entry, line, main, row);
    }
    entry.append(line, detail);
    return entry;
  }

  function hint(row) {
    if (row.last_error === 'awaiting_worker' && row.state === 'searching') return '조회 대기 중';
    if (row.last_error === 'provider_incomplete' && row.state === 'searching') return '택배사 확인 중';
    if (row.last_error === 'unsupported_number') return '조회할 수 없는 번호';
    if (row.state === 'searching') return '배송 기록 기다리는 중';
    return '';
  }

  function fillDetail(detail, row, selected, events, trashed) {
    if (row.last_error === 'unsupported_number') detail.append(el('p', '이 번호는 택배넷 조회 형식이 아니에요. 운송장번호를 확인해 주세요.'));
    else if (row.state === 'searching') detail.append(el('p', row.last_error === 'awaiting_worker'
      ? '번호를 저장했어요. 자동 조회 결과를 기다리는 중입니다.' : '아직 배송 기록이 없어요. 자동으로 다시 조회합니다.'));
    if (trashed) detail.append(el('p', '휴지통에 있는 동안은 조회하지 않아요. 30일이 지나면 지워지고, 그 전에 되살리면 다시 조회합니다.', 'parcel-quiet'));
    const actions = el('div', null, 'parcel-actions');
    const choose = async key => {
      try {
        await call(client.rpc('parcel_choose', {p_id:row.id, p_key:key}).abortSignal(controller.signal));
        collapsed.add(row.id);
        await load(true);
      } catch {
        if (!controller.signal.aborted) say('처리하지 못했습니다. 다시 시도해 주세요.', true);
      }
    };
    if (!trashed && row.state === 'choose') for (const hit of row.candidates) actions.append(button(hit.label, () => void choose(hit.key)));
    if (!trashed && row.state === 'confirmed') actions.append(button('추적 시작', () => void choose(null), 'button button-primary'));
    if (actions.childElementCount) detail.append(actions);
    if (selected?.observedAt) detail.append(el('small', '택배사 확인: ' + displayTime(selected.observedAt), 'parcel-quiet'));
    if (events.length) {
      const ol = el('ol', null, 'parcel-events');
      for (const e of events) {
        const li = el('li');
        li.append(el('span', e.status ?? ''), el('time', displayTime(e.at), 'parcel-quiet'));
        ol.append(li);
      }
      detail.append(ol);
    }
    if (!trashed && row.state !== 'choose' && row.last_error !== 'unsupported_number') {
      const more = el('details', null, 'parcel-retry'), retry = el('form'), carrier = el('input', null, 'control');
      const go = el('button', '다시 조회', 'button'), docs = el('a', '택배사 코드 보기');
      carrier.setAttribute('aria-label', '택배사 코드'); carrier.placeholder = '택배사 코드 (예: coupang)'; carrier.maxLength = 40;
      docs.href = 'https://taekbae.net/docs/api/tracking/carriers'; docs.target = '_blank'; docs.rel = 'noopener noreferrer';
      retry.append(carrier, go);
      retry.onsubmit = async e => {
        e.preventDefault();
        const key = carrier.value.trim().toLowerCase();
        if ((key && !/^[a-z][a-z0-9_-]{0,39}$/.test(key)) || (!key && row.state !== 'unresolved')) { say('택배사 코드를 입력해 주세요.', true); return; }
        go.disabled = true;
        try {
          await call(client.rpc('parcel_retry', {p_id:row.id, p_carrier:key || null}).abortSignal(controller.signal));
          await load(true);
        } catch {
          if (!controller.signal.aborted) say('조회 중이면 잠시 뒤 다시 시도해 주세요.', true);
        } finally {
          go.disabled = false;
        }
      };
      more.append(el('summary', '다른 택배사로 조회'), retry, docs);
      detail.append(more);
    }
  }

  // 밀어서 휴지통(오른쪽으로 밀기): 행마다 가로 스크롤 트랙 [휴지통 | 내용]
  function alignTrack(track) {
    const content = track.querySelector('.clipboard-swipe-content');
    if (content && !track.hasAttribute('data-committed')) track.scrollLeft = content.offsetLeft;
  }
  const trackResize = 'ResizeObserver' in window
    ? new ResizeObserver(() => { for (const t of list.querySelectorAll('.clipboard-swipe-track')) alignTrack(t); }) : null;
  trackResize?.observe(list);

  function wrapSwipe(entry, line, main, row) {
    const track = el('div', null, 'clipboard-swipe-track');
    track.dataset.noPageSwipe = '';
    const content = el('div', null, 'clipboard-swipe-content');
    const side = el('div', null, 'clipboard-swipe-side');
    side.dataset.op = 'trash';
    side.setAttribute('aria-hidden', 'true');
    side.append(icon('clipboard-swipe-icon', trashIcon), el('span', '휴지통'));
    line.replaceChild(track, main);
    content.append(main);
    track.append(side, content);
    entry.classList.add('clipboard-swipe-row');
    requestAnimationFrame(() => alignTrack(track));
    // 사람이 이 행을 만진 직후에만 확정 (다시 그리며 저절로 붙는 경우 막기)
    let touchedAt = 0;
    const touch = () => { touchedAt = Date.now(); };
    for (const type of ['pointerdown', 'pointermove', 'touchstart', 'touchmove', 'wheel']) track.addEventListener(type, touch, {passive:true});
    track.addEventListener('scroll', () => {
      const offset = track.scrollLeft - content.offsetLeft;
      if (offset > -1) { entry.removeAttribute('data-swipe'); entry.removeAttribute('data-swipe-ready'); return; }
      entry.dataset.swipe = 'trash';
      entry.toggleAttribute('data-swipe-ready', Math.abs(offset) >= track.clientWidth * .5);
    }, {passive:true});
    bindMouseDrag(track, content);
    if (!('IntersectionObserver' in window)) return;
    const observer = new IntersectionObserver(items => {
      for (const item of items) {
        const fresh = Date.now() - touchedAt <= 1500;
        if (item.intersectionRatio < .95 || track.hasAttribute('data-committed') || !entry.hasAttribute('data-swipe') ||
            !item.boundingClientRect.width || !fresh) {
          if (item.intersectionRatio >= .95 && !track.hasAttribute('data-committed') && !fresh) alignTrack(track);
          continue;
        }
        track.setAttribute('data-committed', '');
        navigator.vibrate?.(8);
        const ms = reducedMotion?.matches ? 120 : 260;
        entry.style.height = entry.offsetHeight + 'px';
        entry.style.overflow = 'hidden';
        void entry.offsetHeight;
        entry.style.transition = `height ${ms}ms ease, opacity ${ms}ms ease, margin ${ms}ms ease, padding ${ms}ms ease`;
        Object.assign(entry.style, {height:'0px', opacity:'0', marginTop:'0px', paddingTop:'0px', borderTopWidth:'0px'});
        setTimeout(() => queueTrash(row), ms);
      }
    }, {root:track, threshold:[.95]});
    observer.observe(side);
    swipeObservers.add(observer);
  }

  function bindMouseDrag(track, content) {
    // 컴퓨터 마우스로 끌기: 놓을 때 35% 넘게 끌었으면 휴지통 쪽으로 붙음
    let start = null;
    track.addEventListener('pointerdown', event => {
      if (event.pointerType !== 'mouse' || event.button !== 0) return;
      start = {x:event.clientX, left:track.scrollLeft, moved:false, id:event.pointerId};
    });
    track.addEventListener('pointermove', event => {
      if (!start || event.pointerId !== start.id) return;
      const dx = event.clientX - start.x;
      if (!start.moved) {
        if (Math.abs(dx) < 6) return;
        start.moved = true;
        track.setPointerCapture(event.pointerId);
        track.style.scrollSnapType = 'none';
        track.setAttribute('data-dragging', '');
      }
      track.scrollLeft = start.left - dx;
    });
    const end = () => {
      if (!start) return;
      const drag = start;
      start = null;
      if (!drag.moved) return;
      const offset = track.scrollLeft - content.offsetLeft;
      track.scrollTo({left:offset <= -track.clientWidth * .35 ? 0 : content.offsetLeft, behavior:'smooth'});
      track.setAttribute('data-dragged', '');
      setTimeout(() => track.removeAttribute('data-dragged'), 60);
      setTimeout(() => { track.style.scrollSnapType = ''; track.removeAttribute('data-dragging'); }, 420);
    };
    track.addEventListener('pointerup', end);
    track.addEventListener('pointercancel', end);
    // 끌기 직후의 클릭(펼치기)은 무시
    track.addEventListener('click', event => {
      if (!track.hasAttribute('data-dragged')) return;
      event.preventDefault();
      event.stopPropagation();
    }, true);
  }

  // 휴지통으로: 바로 숨기고 5초 동안 되돌리기를 띄운 뒤 저장
  function queueTrash(row) {
    if (pending) void commit(pending);
    const move = {row};
    move.timer = setTimeout(() => void commit(move), undoDelay);
    pending = move;
    hiddenIds.add(row.id);
    draw(true);
    undoText.textContent = `${row.number} 송장을 휴지통으로 옮겼습니다.`;
    undoBar.hidden = false;
  }
  async function commit(move) {
    clearTimeout(move.timer);
    if (pending === move) { pending = null; undoBar.hidden = true; }
    try {
      await call(client.rpc('parcel_trash', {p_id:move.row.id, p_trash:true}));
    } catch {
      if (!disposed) say('휴지통으로 옮기지 못했습니다.', true);
    } finally {
      hiddenIds.delete(move.row.id);
      if (!disposed) void load(true);
    }
  }
  function cancelMove() {
    const move = pending;
    if (!move) return;
    clearTimeout(move.timer);
    pending = null;
    hiddenIds.delete(move.row.id);
    undoBar.hidden = true;
    draw(true);
  }
  // 되살렸으면 true, 못 했으면 false를 돌려준다.
  async function restore(row, control) {
    if (control) control.disabled = true;
    let ok = false;
    try {
      await call(client.rpc('parcel_trash', {p_id:row.id, p_trash:false}).abortSignal(controller.signal));
      ok = true;
      say(`${row.number} 송장을 되살렸습니다.`);
    } catch {
      if (!controller.signal.aborted) say('되살리지 못했습니다.', true);
    }
    await load(true);
    return ok;
  }
  async function restoreMany(items) {
    let failed = 0;
    for (const row of items) {
      try { await call(client.rpc('parcel_trash', {p_id:row.id, p_trash:false}).abortSignal(controller.signal)); }
      catch { failed += 1; }
    }
    if (!controller.signal.aborted) say(failed ? `${failed}개는 되살리지 못했습니다.` : '모두 되살렸습니다.', Boolean(failed));
    await load(true);
  }

  form.onsubmit = async e => {
    e.preventDefault();
    say('');
    const number = input.value.trim().replace(/[ -]/g, '').toUpperCase();
    if (!/^[A-Z0-9]{8,20}$/.test(number) || !/[0-9]/.test(number) || /^P[0-9]+$/.test(number)) {
      say('숫자를 포함한 8~20자 운송장번호를 입력해 주세요.', true);
      return;
    }
    submit.disabled = true;
    try {
      const {error} = await client.from('parcel_lookups').insert({number, auto_track:check.checked}).abortSignal(controller.signal);
      if (error && error.code !== '23505') throw error;
      if (!error) { say('번호를 등록했습니다.'); input.value = ''; await load(true); return; }
      // 이미 있는 번호: 휴지통에 있으면 되살림
      await load(true);
      // 목록에 안 보이는 오래된 휴지통 번호도 찾도록 번호로 직접 읽는다.
      const existing = rows.find(row => row.number === number) ?? (trashSupported
        ? (await call(client.from('parcel_lookups').select(columns + ',deleted_at').eq('number', number).limit(1).abortSignal(controller.signal)))?.[0]
        : null);
      if (existing?.deleted_at) {
        if (await restore(existing)) {
          input.value = '';
          say('휴지통에 있던 번호를 되살렸습니다.');
        } else if (!controller.signal.aborted) say('휴지통에 있던 번호를 되살리지 못했습니다. 다시 시도해 주세요.', true);
      } else say('이미 등록한 번호입니다.');
    } catch {
      if (!controller.signal.aborted) say('번호를 저장하지 못했습니다. 다시 시도해 주세요.', true);
    } finally {
      submit.disabled = false;
    }
  };
  refresh.element.addEventListener('click', () => void load(true));
  void load(true);
  // 밀거나 입력하는 중에는 다시 그리지 않음
  const busy = () => pending || list.querySelector('[data-swipe], [data-dragging], details[open]') || list.contains(document.activeElement);
  const timer = setInterval(() => {
    if (document.hidden) return;
    if (waiting && !busy()) void load();
    else updateTimes();
  }, 15000);
  return {
    element:root,
    dispose() {
      disposed = true;
      clearInterval(timer);
      trackResize?.disconnect();
      for (const observer of swipeObservers) observer.disconnect();
      // 되돌리기 시간 안에 다른 화면으로 가면 그대로 휴지통으로
      if (pending) void commit(pending);
      controller.abort();
    },
  };
}
