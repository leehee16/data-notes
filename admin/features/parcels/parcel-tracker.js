import { button, card, chips, el, empty, field, iconButton, page, pageHead } from '../../design/ui.js';
import { popup } from '../../design/popup.js';
import { alignSwipe, swipeRow } from '../../design/swipe-row.js';
import {createNotice} from '../../design/notice.js';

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
const terminalLabel = {returned:'반송', cancelled:'취소'};
const stateText = (row, selected) => [states[row.state] ?? '상태 미확인', terminalLabel[selected?.status]].filter(Boolean).join(' · ');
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
  const hiddenIds = new Set(), swipes = new Set(); // swipes: 줄마다 밀기를 멈추는 함수
  const controller = new AbortController();

  // 공통 화면 틀(좁게) 안에 제목 줄(제목·새로고침)과 카드 하나
  const root = page({className:'parcel-tracker'});
  const head = pageHead('택배 추적', {onRefresh:() => void load(true), refreshLabel:'택배 목록 새로고침'});
  const body = card(null, {className:'parcel-card'});

  const form = el('form', null, 'parcel-form');
  const input = el('input', null, 'control'), check = el('input'), label = el('label', null, 'parcel-autostart'), submit = button('조회', {submit:true});
  input.setAttribute('aria-label', '운송장번호'); input.placeholder = '운송장번호'; input.required = true; input.maxLength = 56;
  check.type = 'checkbox'; check.checked = true; label.append(check, ' 배송 완료까지 자동 추적');
  // 카드 첫 줄: 운송장 조회와 오른쪽 끝의 새로고침.
  form.append(input, submit, label, head.actions);

  const notice = createNotice(root), loadNotice = createNotice(root);
  const bar = el('div', null, 'parcel-bar');
  const counts = el('span', null, 'parcel-counts');
  // 보기 탭(전체·휴지통): 공통 탭
  const views = chips([{value:'all', label:'전체'}, {value:'trash', label:'휴지통'}], {label:'택배 보기', tabs:true, onChange:value => changeMode(value)});
  views.element.classList.add('parcel-views');
  const trashTab = views.element.querySelector('[data-value="trash"]');
  trashTab.hidden = true;
  bar.append(views.element, counts);
  const list = el('div', null, 'parcel-list');

  // 줄을 누르면 열리는 자세히 보기. 배송 기록과 택배사 고르기는 여기에서 본다.
  let openId = null, drawn = '', retry = null;
  const box = popup({wide:true, onSubmit:() => retry?.(), onClose() { openId = null; drawn = ''; box.body.replaceChildren(); box.foot.replaceChildren(); notice.clear('bad'); }});
  body.append(form, bar, list, box.element);
  root.append(head.element, body);

  function say(text, error = false) { if (!text) notice.clear(); else if (error) notice.bad(text); else notice.ok(text); }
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
    head.setBusy(true);
    if (!rows.length) loadNotice.busy('불러오는 중…');
    try {
      rows = await fetchRows();
      if (disposed) return;
      loadNotice.clear();
      waiting = rows.some(row => !row.deleted_at && (row.state === 'searching' || row.state === 'tracking'));
      draw(force);
    } catch {
      if (!controller.signal.aborted) loadNotice.bad('목록을 불러오지 못했어요. 새로고침을 눌러 주세요.');
    } finally {
      loading = false;
      head.setBusy(false);
      if (refreshAgain) { refreshAgain = false; void load(true); }
    }
  }

  function changeMode(next) {
    if (mode === next) return;
    mode = next;
    views.set(next);
    draw(true);
  }

  function draw(force) {
    const visible = rows.filter(row => !hiddenIds.has(row.id));
    drawDetail();
    const {active, done, trash} = splitParcels(visible);
    trashTab.hidden = !trashSupported || (!trash.length && mode !== 'trash');
    trashTab.textContent = trash.length ? `휴지통 ${trash.length}` : '휴지통';
    counts.textContent = mode === 'trash' ? '' :
      [active.length && `진행 중 ${active.length}`, done.length && `배송 완료 ${done.length}`].filter(Boolean).join(' · ');
    const next = JSON.stringify([mode, trashSupported, visible.map(r =>
      [r.id, r.state, r.selected_key, r.last_error, r.deleted_at, parcelSummary(r).at, (r.candidates ?? []).length])]);
    if (!force && next === signature) { updateTimes(); return; }
    signature = next;
    for (const stop of swipes) stop();
    swipes.clear();
    if (mode === 'trash') {
      const restoreAll = trash.length > 1 ? button('모두 되살리기', {small:true, onClick:() => void restoreMany(trash)}) : null;
      list.replaceChildren(trash.length ? section(null, trash, restoreAll) : empty('휴지통이 비어 있어요.'));
      return;
    }
    const parts = [];
    if (active.length) parts.push(section('진행 중', active));
    if (done.length) parts.push(section('배송 완료', done));
    list.replaceChildren(...(parts.length ? parts
      : [empty('등록한 택배가 없어요. 운송장번호를 넣고 조회하면 여기에 나와요.')]));
  }

  function section(title, items, extra) {
    const box = el('section', null, 'parcel-group');
    if (title || extra) {
      const top = el('div', null, 'parcel-group-head');
      if (title) top.append(el('h2', title));
      if (extra) top.append(extra);
      box.append(top);
    }
    const ul = el('ul', null, 'parcel-rows');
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
    const entry = el('li', null, 'parcel-row');
    entry.dataset.rowId = row.id;
    entry.dataset.state = row.state;
    const line = el('div', null, 'parcel-line');
    const main = el('button', null, 'parcel-main');
    main.type = 'button';
    main.setAttribute('aria-haspopup', 'dialog');
    main.addEventListener('click', () => { openId = row.id; drawDetail(); box.open(); });
    const title = el('span', null, 'parcel-title');
    title.append(el('span', carrier || '택배사 확인 전', 'parcel-carrier'), el('span', row.number, 'parcel-number'));
    const meta = el('span', null, 'parcel-meta');
    const pill = el('span', stateText(row, selected), 'parcel-state');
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
      meta.append(el('span', left > 0 ? `${left}일 뒤 지워져요` : '곧 지워져요', 'parcel-note'));
    }
    main.append(title, meta);
    line.append(main);

    if (trashed) {
      const back = iconButton(`${row.number} 되살리기`, 'restore', {className:'ui-row-action', hint:'되살리기', onClick:() => void restore(row, back)});
      line.append(back);
    } else if (trashSupported) {
      const {track, stop} = swipeRow(entry, [main], {left:{op:'trash', label:'휴지통', icon:'trash', leaves:true}, onSwipe:() => queueTrash(row)});
      line.append(track, iconButton(`${row.number} 휴지통으로`, 'trash', {className:'ui-row-action', hint:'휴지통으로', onClick:() => queueTrash(row)}));
      swipes.add(stop);
      requestAnimationFrame(() => alignSwipe(track));
    }
    entry.append(line);
    return entry;
  }

  function hint(row) {
    if (row.last_error === 'awaiting_worker' && row.state === 'searching') return '조회 대기 중';
    if (row.last_error === 'provider_incomplete' && row.state === 'searching') return '택배사 확인 중';
    if (row.last_error === 'unsupported_number') return '조회할 수 없는 번호';
    if (row.state === 'searching') return '배송 기록 기다리는 중';
    return '';
  }

  // 열려 있는 자세히 보기를 새 값으로 다시 그린다. 택배사 코드를 쓰는 중이면 그대로 둔다.
  function drawDetail() {
    if (!openId) return;
    const row = rows.find(item => item.id === openId);
    if (!row) { box.close(); return; }
    const next = JSON.stringify([row.id, row.state, row.selected_key, row.last_error, row.deleted_at, row.candidates]);
    if (next === drawn || box.body.querySelector('input')?.value.trim()) return;
    drawn = next;
    const {selected, events, carrier} = parcelSummary(row);
    const trashed = Boolean(row.deleted_at);
    box.heading.textContent = `${carrier || '택배사 확인 전'} · ${row.number}`;
    const state = el('p', stateText(row, selected), 'parcel-state');
    state.dataset.state = row.state;
    const parts = [state];
    if (row.last_error === 'unsupported_number') parts.push(el('p', '택배넷에서 조회할 수 없는 번호예요. 운송장번호를 확인해 주세요.'));
    else if (row.state === 'searching') parts.push(el('p', row.last_error === 'awaiting_worker'
      ? '번호를 저장했어요. 조회 결과를 기다리고 있어요.' : '아직 배송 기록이 없어요. 자동으로 다시 조회해요.'));
    if (trashed) parts.push(el('p', '휴지통에 있는 동안은 조회하지 않아요. 30일이 지나면 지워지고, 그 전에 되살리면 다시 조회해요.', 'parcel-quiet'));

    const choose = async key => {
      box.setBusy(true);
      try {
        await call(client.rpc('parcel_choose', {p_id:row.id, p_key:key}).abortSignal(controller.signal));
        await load(true);
      } catch {
        if (!controller.signal.aborted) notice.bad('저장하지 못했어요. 다시 눌러 주세요.');
      } finally { box.setBusy(false); }
    };
    if (!trashed && row.state === 'choose') {
      const actions = el('div', null, 'parcel-actions');
      actions.append(...row.candidates.map(hit => button(hit.label, {small:true, onClick:() => void choose(hit.key)})));
      parts.push(actions);
    }
    if (events.length) {
      const list = el('ol', null, 'parcel-events');
      for (const event of events) {
        const item = el('li');
        item.append(el('span', event.status ?? ''), el('time', displayTime(event.at), 'parcel-quiet'));
        list.append(item);
      }
      parts.push(list);
    }
    if (selected?.observedAt) parts.push(el('p', '택배사 확인: ' + displayTime(selected.observedAt), 'parcel-quiet'));

    retry = null;
    const foot = [];
    if (trashed) foot.push(button('되살리기', {primary:true, onClick:async () => { box.setBusy(true); const done = await restore(row); box.setBusy(false); if (done) box.close(); }}));
    else {
      if (trashSupported) foot.push(button('휴지통으로', {className:'ui-popup-start', onClick:() => { box.close(); queueTrash(row); }}));
      if (row.state === 'confirmed') foot.push(button('추적 시작', {primary:true, onClick:() => void choose(null)}));
      if (row.state !== 'choose' && row.last_error !== 'unsupported_number') {
        const code = el('input', null, 'control');
        code.placeholder = '택배사 코드 (예: coupang)';
        code.maxLength = 40;
        const docs = el('a', '택배사 코드 보기', 'parcel-quiet');
        docs.href = 'https://taekbae.net/docs/api/tracking/carriers'; docs.target = '_blank'; docs.rel = 'noopener noreferrer';
        parts.push(field('다른 택배사로 조회', code), docs);
        foot.push(button('다시 조회', {submit:true}));
        retry = () => void lookUpAgain(row, code);
      }
    }
    box.body.replaceChildren(...parts);
    box.foot.replaceChildren(...foot);
  }
  async function lookUpAgain(row, code) {
    const key = code.value.trim().toLowerCase();
    if ((key && !/^[a-z][a-z0-9_-]{0,39}$/.test(key)) || (!key && row.state !== 'unresolved')) { notice.bad('택배사 코드를 적어 주세요.'); code.focus(); return; }
    box.setBusy(true);
    try {
      await call(client.rpc('parcel_retry', {p_id:row.id, p_carrier:key || null}).abortSignal(controller.signal));
      code.value = '';
      await load(true);
    } catch {
      if (!controller.signal.aborted) notice.bad('다시 조회하지 못했어요. 조회 중이면 잠시 뒤 다시 눌러 주세요.');
    } finally { box.setBusy(false); }
  }

  // 밀어서 휴지통(오른쪽으로 밀기)
  const trackResize = 'ResizeObserver' in window
    ? new ResizeObserver(() => { for (const track of list.querySelectorAll('.ui-swipe-track')) alignSwipe(track); }) : null;
  trackResize?.observe(list);

  // 휴지통으로: 바로 숨기고 5초 동안 되돌리기를 띄운 뒤 저장
  function queueTrash(row) {
    if (pending) void commit(pending);
    const move = {row};
    move.timer = setTimeout(() => void commit(move), undoDelay);
    pending = move;
    hiddenIds.add(row.id);
    draw(true);
    notice.undo(`${row.number} 송장을 휴지통으로 옮겼어요.`, cancelMove);
  }
  async function commit(move) {
    clearTimeout(move.timer);
    if (pending === move) { pending = null; notice.endUndo(); }
    try {
      await call(client.rpc('parcel_trash', {p_id:move.row.id, p_trash:true}));
    } catch {
      if (!disposed) say('휴지통으로 옮기지 못했어요. 다시 눌러 주세요.', true);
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
    notice.endUndo();
    draw(true);
  }
  // 되살렸으면 true, 못 했으면 false를 돌려준다.
  async function restore(row, control) {
    if (control) control.disabled = true;
    let ok = false;
    try {
      await call(client.rpc('parcel_trash', {p_id:row.id, p_trash:false}).abortSignal(controller.signal));
      ok = true;
      say(`${row.number} 송장을 되살렸어요.`);
    } catch {
      if (!controller.signal.aborted) say('되살리지 못했어요. 다시 눌러 주세요.', true);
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
    if (!controller.signal.aborted) say(failed ? `${failed}개는 되살리지 못했어요.` : '모두 되살렸어요.', Boolean(failed));
    await load(true);
  }

  form.onsubmit = async e => {
    e.preventDefault();
    say('');
    const number = input.value.trim().replace(/[ -]/g, '').toUpperCase();
    if (!/^[A-Z0-9]{8,20}$/.test(number) || !/[0-9]/.test(number) || /^P[0-9]+$/.test(number)) {
      say('숫자가 들어간 8~20자 운송장번호를 적어 주세요.', true);
      return;
    }
    submit.disabled = true;
    try {
      const {error} = await client.from('parcel_lookups').insert({number, auto_track:check.checked}).abortSignal(controller.signal);
      if (error && error.code !== '23505') throw error;
      if (!error) { say('번호를 등록했어요.'); input.value = ''; await load(true); return; }
      // 이미 있는 번호: 휴지통에 있으면 되살림
      await load(true);
      // 목록에 안 보이는 오래된 휴지통 번호도 찾도록 번호로 직접 읽는다.
      const existing = rows.find(row => row.number === number) ?? (trashSupported
        ? (await call(client.from('parcel_lookups').select(columns + ',deleted_at').eq('number', number).limit(1).abortSignal(controller.signal)))?.[0]
        : null);
      if (existing?.deleted_at) {
        if (await restore(existing)) {
          input.value = '';
          say('휴지통에 있던 번호를 되살렸어요.');
        } else if (!controller.signal.aborted) say('휴지통에 있던 번호를 되살리지 못했어요. 다시 눌러 주세요.', true);
      } else notice.info('이미 등록한 번호예요.');
    } catch {
      if (!controller.signal.aborted) say('번호를 저장하지 못했어요. 다시 눌러 주세요.', true);
    } finally {
      submit.disabled = false;
    }
  };
  void load(true);
  // 밀거나 입력하는 중에는 다시 그리지 않음
  const busy = () => pending || list.querySelector('[data-swipe], [data-dragging]') || list.contains(document.activeElement);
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
      for (const stop of swipes) stop();
      box.close();
      // 되돌리기 시간 안에 다른 화면으로 가면 그대로 휴지통으로
      if (pending) void commit(pending);
      controller.abort();
    },
  };
}
