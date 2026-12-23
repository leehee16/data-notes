import {el, button, page, pageHead, chips, status as statusLine, card } from '../../design/ui.js';
import {STATE, addDays, canonicalMember, deliveryText, kstDay, kstTime, lineKey, longDay, memberActions, money, orderSeen, paymentSummary, paymentText, recordLabel, shortDay, storeName} from './purchases-logic.js';
import {createNotice} from '../../design/notice.js';

// 구매 연결: 결제 한 건이 한 줄. 주문·배송·산 물건이 옆에 붙고, 모르는 칸은 점선으로 남는다.
// 2주씩 읽고, 내리면 더 읽는다. 붙이기·떼기·맞음·되돌리기는 hojin-dw의 사람 결정 표에 남는다.
// 물건에 담기와 활동(기록 잔디) 연결은 hojin-apps에 남는다.
const URL_ = 'https://fdlkifewgzkaadplfxmp.supabase.co/functions/v1/purchase-links';

const ACTION_LABEL = {confirm:'맞음', detach:'떼기', reset:'되돌리기'};
const ACTION_TITLE = {
  confirm:'추정으로 묶인 연결이 맞다고 확정해요.',
  detach:'이 기록을 이 결제에서 떼어 따로 둬요.',
  reset:'직접 붙이거나 뗀 것을 지우고 자동 연결로 돌려요.',
};
const ACTION_DONE = {confirm:'맞다고 확정했습니다', detach:'떼어 냈습니다', reset:'자동 연결로 되돌렸습니다', attach:'붙였습니다'};
const CHIPS = [['all', '전체', 'total'], ['no_order', '주문 모름', 'no_order'], ['no_delivery', '배송 모름', 'no_delivery']];

const chunks = (list, size = 80) => Array.from({length:Math.ceil(list.length / size)}, (_, i) => list.slice(i * size, (i + 1) * size));

export function mountPurchases(client) {
  const controller = new AbortController();
  const signal = controller.signal;
  const today = kstDay(new Date().toISOString());
  let tab = 'all';
  let chip = 'all';
  let purchases = [];
  let nextBefore = null;
  let counts = null;
  let ticket = 0;          // 늦게 온 응답은 버린다
  let loading = false;
  let openKey = null;      // 팝업에 띄운 결제(대표 기록의 주문 번호)
  const things = new Map();      // '주문#줄' → {id, review, linked}
  const activities = new Map();  // order_key → [{entry_id, record_date, tracker_id, category_id}]
  let names = null;              // 기록 잔디 이름

  const root = page({className:'purchases-view'});
  const head = pageHead('구매 연결', {onRefresh:() => load()});
  const modes = chips([{value:'all', label:'날짜별 전부'}, {value:'issues', label:'확인할 것'}], {
    selected:tab, label:'보기', tabs:true, onChange:value => { tab = value; load(); },
  });
  const filters = chips(CHIPS.map(([value, label]) => ({value, label})), {
    selected:chip, label:'빈칸', onChange:value => { chip = value; load(); },
  });
  const filterRow = el('div', null, 'purchases-filters');
  filterRow.append(filters.element, el('span', '최근 1년', 'ui-label'));
  const status = statusLine();
  const columns = el('div', null, 'purchases-grid purchases-columns');
  columns.setAttribute('aria-hidden', 'true');
  columns.append(el('span', '결제'), el('span', '주문'), el('span', '배송'), el('span', '산 물건'));
  const list = el('div', null, 'purchases-list');
  const more = button('2주 더 보기');
  more.classList.add('purchases-more');
  more.hidden = true;
  more.onclick = () => loadMore();
  const body = card(null, {className:'purchases-body'});
  const top = el('div', null, 'ui-card-tabs');
  top.append(modes.element, head.actions);
  body.append(top, filterRow, status.element, columns, list, more);
  const notice = createNotice(root), loadNotice = createNotice(root);
  // 결제를 누르면 상세는 가운데 팝업으로 뜬다(줄 아래로 펼치지 않는다). Esc·닫기·바깥 누르면 닫힌다.
  const dialog = el('dialog', null, 'purchases-dialog');
  dialog.setAttribute('aria-label', '결제 상세');
  dialog.onclick = event => { if (event.target === dialog) closeDetail(); };
  dialog.onclose = () => { openKey = null; };
  root.append(head.element, body, dialog);

  // 끝이 가까워지면 다음 2주를 읽는다.
  const watcher = typeof IntersectionObserver === 'function'
    ? new IntersectionObserver(entries => { if (entries.some(e => e.isIntersecting)) loadMore(); }, {rootMargin:'600px'})
    : null;
  const watch = () => { if (watcher) { watcher.unobserve(more); if (nextBefore) watcher.observe(more); } };

  async function call(body) {
    const {data} = await client.auth.getSession();
    const token = data?.session?.access_token;
    if (!token) throw new Error('session');
    const response = await fetch(URL_, {
      method:'POST', signal, cache:'no-store',
      headers:{'Content-Type':'application/json', Authorization:'Bearer ' + token},
      body:JSON.stringify(body),
    });
    if (!response.ok) throw new Error('http ' + response.status);
    return response.json();
  }
  const run = async query => {
    const r = await query.abortSignal(signal);
    if (r.error) throw r.error;
    return r.data ?? [];
  };

  const filter = () => tab === 'issues' ? 'issues' : chip;
  const feed = (before, since) => call({op:'feed', before, filter:filter(), ...(since ? {since} : {})});

  // mode: 'first'(처음부터) | 'more'(다음 2주) | 'same'(지금 보이는 범위를 다시)
  async function read(mode) {
    const mine = ++ticket;
    loading = true;
    head.setBusy(true);
    more.disabled = true;
    const y = window.scrollY;
    if (mode === 'first') { purchases = []; nextBefore = null; render(); loadNotice.busy('불러오는 중…'); }
    if (mode === 'more') loadNotice.busy('이전 2주를 불러오는 중…');
    try {
      const since = mode === 'same' ? (nextBefore ?? purchases.at(-1)?.day ?? null) : null;
      const result = await feed(mode === 'more' ? nextBefore : addDays(today, 1), since);
      if (signal.aborted || mine !== ticket) return;
      const got = result.purchases ?? [];
      purchases = mode === 'more' ? [...purchases, ...got] : got;
      nextBefore = result.next_before ?? null;
      counts = result.counts ?? counts;
      loadNotice.clear();
      render();
      if (mode === 'same') window.scrollTo(0, y);
      loading = false;
      watch();
      await readExtras(got, mine);
    } catch {
      if (signal.aborted || mine !== ticket) return;
      loadNotice.bad('구매를 불러오지 못했습니다. 새로고침해 주세요.');
      if (watcher) watcher.unobserve(more);
    } finally {
      if (mine === ticket) { loading = false; head.setBusy(false); more.disabled = false; }
    }
  }
  const load = () => read('first');
  const loadMore = () => (loading || !nextBefore ? null : read('more'));

  // 물건에 담겼는지, 이어 둔 활동이 있는지(hojin-apps). 못 읽어도 결제 목록은 그대로 둔다.
  async function readExtras(list_, mine) {
    try {
      const lineOrders = [...new Set(list_.flatMap(p => (p.lines ?? []).map(l => l.order_key)))];
      const sources = [];
      for (const part of chunks(lineOrders)) sources.push(...await run(client.from('item_sources').select('id,order_key,line_no,review').in('order_key', part)));
      const linked = new Set();
      for (const part of chunks(sources.map(r => r.id))) {
        for (const r of await run(client.from('item_source_links').select('source_id').in('source_id', part))) linked.add(r.source_id);
      }
      for (const r of sources) things.set(lineKey(r), {id:r.id, review:r.review, linked:linked.has(r.id)});
      await readActivities(list_.flatMap(p => p.members.map(m => m.order_key)));
    } catch {
      if (signal.aborted || mine !== ticket) return;
      notice.bad('물건·활동 연결을 불러오지 못했습니다.');
    }
    if (!signal.aborted && mine === ticket) render();
  }

  async function readActivities(keys) {
    const rows = [];
    for (const part of chunks(keys)) rows.push(...await run(client.from('purchase_activities').select('order_key,entry_id,tracker_entries(record_date,tracker_id,category_id)').in('order_key', part)));
    for (const key of keys) activities.delete(key);
    for (const r of rows) {
      if (!activities.has(r.order_key)) activities.set(r.order_key, []);
      activities.get(r.order_key).push({order_key:r.order_key, entry_id:r.entry_id, ...r.tracker_entries});
    }
    if (rows.length) await readNames();
  }
  async function readNames() {
    if (names) return;
    const [trackers, categories] = await Promise.all([
      run(client.from('trackers').select('id,name')),
      run(client.from('tracker_categories').select('id,name')),
    ]);
    names = new Map([...trackers, ...categories].map(r => [r.id, r.name]));
  }
  const entryName = e => names?.get(e.category_id) ?? names?.get(e.tracker_id) ?? '기록';
  const linkedEntries = p => p.members.flatMap(m => activities.get(m.order_key) ?? []);

  async function decide(action, orderKey, target, label, control) {
    if (control) control.disabled = true;
    try {
      await call({op:'decide', action, order_key:orderKey, ...(target ? {target} : {})});
      if (signal.aborted) return;
      await read('same');
      renderDetail();
      notice.ok(`${label}: ${ACTION_DONE[action]}.`);
    } catch {
      if (signal.aborted) return;
      notice.bad('저장하지 못했습니다. 다시 시도해 주세요.');
      if (control) control.disabled = false;
    }
  }

  async function addThing(line, thing, control) {
    control.disabled = true;
    try {
      await run(client.rpc('item_accept', {p_source_ids:[thing.id]}));
      thing.review = 'accepted';
      thing.linked = true;
      render();
      notice.ok(`${line.name}: 물건에 담았습니다.`);
    } catch {
      if (signal.aborted) return;
      notice.bad('물건에 담지 못했습니다. 다시 시도해 주세요.');
      control.disabled = false;
    }
  }

  function badge(text, tone) {
    const b = el('span', text, 'purchases-badge');
    if (tone) b.dataset.tone = tone;
    return b;
  }

  function unknown(label, text = '?') {
    const cell = el('div', null, 'purchases-cell purchases-unknown');
    cell.append(el('span', label, 'purchases-cell-label'), el('span', text, 'purchases-cell-value'));
    return cell;
  }
  function known(label, seen, value) {
    const cell = el('div', null, 'purchases-cell');
    cell.append(el('span', label, 'purchases-cell-label'), el('strong', seen, 'purchases-cell-value'));
    if (value) cell.append(el('span', value, 'purchases-cell-sub'));
    return cell;
  }
  function none(label) {
    const cell = known(label, '—');
    cell.classList.add('purchases-none');
    return cell;
  }

  function lineRow(line) {
    const li = el('li', null, 'purchases-line');
    const name = el('span', line.name + (Number(line.qty) > 1 ? ` ×${Number(line.qty)}` : ''), 'purchases-line-name');
    if (line.detail) name.title = line.detail;
    li.append(name, el('span', money(line.paid, line.currency), 'purchases-line-price'));
    if (line.cancelled) li.classList.add('purchases-cancelled');
    const thing = things.get(lineKey(line));
    if (thing?.linked) li.append(el('span', '물건 ✓', 'purchases-thing'));
    else if (thing?.review === 'pending' && !line.cancelled) {
      const add = button('+ 물건');
      add.classList.add('purchases-thing');
      add.setAttribute('aria-label', line.name + ' 물건에 담기');
      add.onclick = () => addThing(line, thing, add);
      li.append(add);
    }
    return li;
  }

  function memberRow(p, m) {
    const row = el('li', null, 'purchases-member');
    const line = el('p', null, 'purchases-member-line');
    line.append(el('span', recordLabel(m), 'purchases-member-kind'));
    if (m.seller || m.platform) line.append(' ' + (m.seller || m.platform));
    const meta = [m.day, kstTime(m.at), money(m.amount, m.currency)].filter(Boolean).join(' · ');
    line.append(el('span', ' · ' + meta, 'purchases-quiet'));
    line.append(' ', badge(m.manual ? '직접' : '인식'));
    if (m.estimated) line.append(' ', badge('추정', 'warn'));
    row.append(line);
    if (m.basis && p.members.length > 1) row.append(el('p', '묶인 근거: ' + m.basis, 'purchases-basis'));
    const actions = memberActions(p, m);
    if (actions.length) {
      const bar = el('div', null, 'purchases-actions');
      for (const a of actions) {
        const b = button(ACTION_LABEL[a]);
        b.title = ACTION_TITLE[a];
        b.onclick = () => decide(a, m.order_key, null, recordLabel(m), b);
        bar.append(b);
      }
      row.append(bar);
    }
    return row;
  }

  async function showCandidates(p, box, control) {
    control.disabled = true;
    box.replaceChildren();
    notice.busy('후보 찾는 중…');
    const canon = canonicalMember(p);
    try {
      const {candidates = []} = await call({op:'candidates', order_key:canon.order_key});
      if (signal.aborted) return;
      notice.clear();
      if (!candidates.length) { box.replaceChildren(el('p', '앞뒤 3일 안에 붙일 기록이 없어요.', 'purchases-quiet')); control.disabled = false; return; }
      const ul = el('ul', null, 'purchases-candidates');
      for (const c of candidates) {
        const li = el('li', null, 'purchases-candidate');
        const text = el('p', null, 'purchases-member-line');
        text.append(el('span', recordLabel(c), 'purchases-member-kind'));
        if (c.seller || c.platform) text.append(' ' + (c.seller || c.platform));
        const meta = [c.day, kstTime(c.at), money(c.amount, c.currency), c.members > 1 ? `${c.members}개 기록 묶음` : null,
          c.lines ? `상품 ${c.lines}줄` : null].filter(Boolean).join(' · ');
        text.append(el('span', ' · ' + meta, 'purchases-quiet'));
        const attach = button('붙이기');
        attach.title = '이 기록(과 함께 묶인 기록)을 이 결제에 붙여요.';
        attach.onclick = () => decide('attach', c.order_key, canon.order_key, recordLabel(c), attach);
        li.append(text, attach);
        ul.append(li);
      }
      const close = button('닫기');
      close.onclick = () => { box.replaceChildren(); control.disabled = false; };
      box.replaceChildren(el('p', '앞뒤 3일 안, 금액이 가까운 순', 'purchases-quiet'), ul, close);
    } catch {
      if (signal.aborted) return;
      notice.clear();
      box.replaceChildren(el('p', '후보를 불러오지 못했습니다.', 'purchases-quiet'));
      control.disabled = false;
    }
  }

  // 활동 고르기: 결제 앞뒤 3일의 기록 잔디 기록
  async function showActivities(p, box, control) {
    control.disabled = true;
    box.replaceChildren();
    notice.busy('기록을 찾는 중…');
    const canon = canonicalMember(p);
    try {
      const entries = await run(client.from('tracker_entries').select('id,record_date,tracker_id,category_id')
        .gte('record_date', addDays(p.day, -3)).lte('record_date', addDays(p.day, 3)).order('record_date'));
      await readNames();
      if (signal.aborted) return;
      notice.clear();
      const linked = new Map(linkedEntries(p).map(e => [e.entry_id, e]));
      const close = button('닫기');
      close.onclick = () => { box.replaceChildren(); control.disabled = false; };
      if (!entries.length) { box.replaceChildren(el('p', '앞뒤 3일 안에 기록 잔디 기록이 없어요.', 'purchases-quiet'), close); return; }
      const ul = el('ul', null, 'purchases-candidates');
      for (const e of entries) {
        const li = el('li', null, 'purchases-candidate');
        const on = linked.get(e.id);
        const act = button(on ? '해제' : '연결');
        act.onclick = () => setActivity(on ? on.order_key : canon.order_key, e.id, !on, entryName(e), act);
        li.append(el('p', `${longDay(e.record_date, today)} · ${entryName(e)}`, 'purchases-member-line'), act);
        ul.append(li);
      }
      box.replaceChildren(ul, close);
    } catch {
      if (signal.aborted) return;
      notice.clear();
      box.replaceChildren(el('p', '기록을 불러오지 못했습니다.', 'purchases-quiet'));
      control.disabled = false;
    }
  }

  async function setActivity(orderKey, entryId, on, label, control) {
    control.disabled = true;
    try {
      await run(on
        ? client.from('purchase_activities').insert({order_key:orderKey, entry_id:entryId})
        : client.from('purchase_activities').delete().eq('order_key', orderKey).eq('entry_id', entryId));
      await readActivities(purchases.flatMap(p => p.members.map(m => m.order_key)));
      if (signal.aborted) return;
      render();
      renderDetail();
      notice.ok(`${label}: ${on ? '연결했습니다' : '연결을 풀었습니다'}.`);
    } catch {
      if (signal.aborted) return;
      notice.bad('저장하지 못했습니다. 다시 시도해 주세요.');
      control.disabled = false;
    }
  }

  function detail(p) {
    const box = el('div', null, 'purchases-detail');
    if (p.payments.length) {
      const ul = el('ul', null, 'purchases-rows');
      for (const row of p.payments) ul.append(el('li', paymentText(row)));
      box.append(el('h4', '결제', 'purchases-label'), ul);
    }
    const members = el('ul', null, 'purchases-members');
    for (const m of p.members) members.append(memberRow(p, m));
    box.append(el('h4', `아는 기록 ${p.members.length}`, 'purchases-label'), members);
    const candidateBox = el('div', null, 'purchases-candidate-box');
    const activityBox = el('div', null, 'purchases-candidate-box');
    const attach = button('주문·결제 붙이기');
    attach.title = '같은 결제를 알린 다른 기록(카드 알림·영수증 메일·주문)을 찾아 붙여요.';
    attach.onclick = () => showCandidates(p, candidateBox, attach);
    const activity = button('활동 연결');
    activity.title = '기록 잔디의 기록을 이 결제에 이어요.';
    activity.onclick = () => showActivities(p, activityBox, activity);
    const bar = el('div', null, 'purchases-actions');
    bar.append(attach, activity);
    box.append(bar, candidateBox, activityBox);
    return box;
  }

  function marksFor(p) {
    const marks = el('p', null, 'purchases-marks');
    if (p.members.length > 1) marks.append(badge(`기록 ${p.members.length}건 ${p.members.some(m => m.manual) ? '연결' : '인식'}`));
    if (p.estimated) marks.append(badge('추정', 'warn'));
    const state = STATE.get(p.state);
    if (state && (p.state === 'cancelled' || p.state === 'mismatch')) marks.append(badge(state.label, state.tone));
    for (const e of linkedEntries(p)) marks.append(badge('잔디 · ' + entryName(e)));
    return marks;
  }

  const amountText = p => money(p.net, p.currency) || '금액 없음';

  function openDetail(p) {
    openKey = canonicalMember(p).order_key;
    renderDetail();
    if (!dialog.open) dialog.showModal();
  }
  function closeDetail() {
    openKey = null;
    if (dialog.open) dialog.close();
  }
  // 팝업 내용. 저장한 뒤 다시 읽으면 묶음이 바뀔 수 있어 기록 번호로 다시 찾는다.
  function renderDetail() {
    if (!openKey) return;
    const p = purchases.find(x => x.members.some(m => m.order_key === openKey));
    if (!p) { closeDetail(); return; }
    const top_ = el('div', null, 'purchases-dialog-head');
    const title = el('div', null, 'purchases-dialog-title');
    title.append(el('h2', storeName(p)), el('strong', amountText(p)));
    top_.append(title, el('p', paymentSummary(p, today), 'purchases-meta'));
    const marks = marksFor(p);
    if (marks.childNodes.length) top_.append(marks);
    const foot = el('div', null, 'purchases-dialog-foot');
    const done = button('닫기');
    done.onclick = closeDetail;
    foot.append(done);
    const y = dialog.scrollTop;
    dialog.replaceChildren(top_, detail(p), foot);
    dialog.scrollTop = y;
  }

  function payCell(p) {
    const cell = el('div', null, 'purchases-pay');
    const opener = el('button', null, 'purchases-open');
    opener.type = 'button';
    opener.setAttribute('aria-haspopup', 'dialog');
    opener.append(el('span', storeName(p), 'purchases-store'), el('strong', amountText(p), 'purchases-amount'));
    opener.onclick = () => openDetail(p);
    cell.append(opener, el('p', paymentSummary(p, today), 'purchases-meta'));
    const marks = marksFor(p);
    if (marks.childNodes.length) cell.append(marks);
    return cell;
  }

  function purchaseRow(p) {
    const row = el('article', null, 'purchases-row');
    const grid = el('div', null, 'purchases-grid');
    const cancelled = p.state === 'cancelled';
    const seen = orderSeen(p);
    const order = seen ? known('주문', seen, shortDay(p.order_day, today)) : cancelled ? none('주문') : unknown('주문');
    const ship = p.delivery ? known('배송', '인식', deliveryText(p.delivery, today)) : cancelled ? none('배송') : unknown('배송');
    let items;
    if (p.lines?.length) {
      items = el('ul', null, 'purchases-lines');
      for (const l of p.lines) items.append(lineRow(l));
    } else if (cancelled) items = none('산 물건');
    else items = unknown('산 물건', seen ? '품목 모름' : '산 것 모름');
    items.classList.add('purchases-items');
    grid.append(payCell(p), order, ship, items);
    row.append(grid);
    return row;
  }

  function render() {
    filterRow.hidden = tab === 'issues';
    for (const node of filters.element.children) {
      const [, label, key] = CHIPS.find(c => c[0] === node.dataset.value);
      node.textContent = counts ? `${label} ${counts[key]}` : label;
    }
    more.hidden = !nextBefore;
    columns.hidden = !purchases.length;
    status.set(tab === 'issues' && purchases.length ? '최근 1년에서 금액이 안 맞거나 추정으로 묶인 결제' : '');
    if (!purchases.length) {
      list.replaceChildren(loading ? '' : el('p', tab === 'issues' ? '확인할 결제가 없어요.' : '해당하는 결제가 없어요.', 'purchases-quiet'));
      return;
    }
    list.replaceChildren(...purchases.map(purchaseRow));
  }

  void load();
  return {element:root, leave() { closeDetail(); }, dispose() { controller.abort(); watcher?.disconnect(); closeDetail(); }};
}
