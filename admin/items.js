import {KINDS, KIND_LABEL, SOURCE_LABEL, STATES, STATE_LABEL, defaultKind, groupCandidates, kstDay, matches, money} from './items-logic.js';

// 물건 대장 v0: 구매 줄(item_sources)을 확인해서 내 물건(items)으로 받는 화면.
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
function select(options, value, label) {
  const s = el('select', null, 'control');
  s.setAttribute('aria-label', label);
  for (const [v, t] of options) {
    const o = el('option', t);
    o.value = v;
    o.selected = v === value;
    s.append(o);
  }
  return s;
}
const PAGE = 1000;
const SHOW = 40;

export function mountItems(client) {
  const controller = new AbortController();
  const signal = controller.signal;
  let tab = 'pending', query = '', source = 'all', shown = SHOW;
  let sources = [], items = [], summary = new Map(), products = new Map();

  const root = el('section', null, 'items-view workspace-section');
  const head = el('div', null, 'items-head');
  head.append(el('h1', '물건'));
  const tabs = el('div', null, 'items-tabs');
  tabs.setAttribute('role', 'tablist');
  const tools = el('div', null, 'items-tools');
  const search = el('input', null, 'control');
  search.type = 'search';
  search.placeholder = '이름으로 찾기';
  search.setAttribute('aria-label', '물건 이름으로 찾기');
  const sourcePick = select([['all', '모든 출처'], ...[...SOURCE_LABEL].filter(([k]) => k !== 'manual')], 'all', '출처');
  tools.append(search, sourcePick);
  const status = el('p', null, 'status items-status');
  status.setAttribute('role', 'status');
  const list = el('div', null, 'items-list');
  const more = button('더 보기', 'button items-more');
  root.append(head, tabs, tools, status, list, more);

  const run = async op => {
    const r = await op;
    if (r.error) throw r.error;
    return r.data;
  };

  async function readAll(table, columns, filter) {
    const out = [];
    for (let from = 0; ; from += PAGE) {
      let q = client.from(table).select(columns).range(from, from + PAGE - 1).abortSignal(signal);
      if (filter) q = filter(q);
      const page = await run(q);
      out.push(...page);
      if (page.length < PAGE) return out;
    }
  }

  async function load() {
    status.textContent = '불러오는 중…';
    try {
      const [s, i, sum, p] = await Promise.all([
        readAll('item_sources', 'id,source,platform,order_key,ordered_at,product_name,product_detail,qty,line_amount,currency,delivered_at,product_key,product_key_basis,times_bought,review', q => q.order('ordered_at', {ascending:false, nullsFirst:false})),
        readAll('items', 'id,product_id,name,kind,qty,unit,state,location,acquired_at,paid_amount,currency,note,updated_at', q => q.order('acquired_at', {ascending:false, nullsFirst:false})),
        readAll('item_purchase_summary', 'item_id,purchases,total_paid,last_bought'),
        readAll('item_products', 'id,product_key,key_basis,name'),
      ]);
      if (signal.aborted) return;
      sources = s; items = i;
      summary = new Map(sum.map(r => [r.item_id, r]));
      products = new Map(p.map(r => [r.id, r]));
      status.textContent = '';
      render();
    } catch {
      if (!signal.aborted) status.textContent = '물건 목록을 불러오지 못했습니다. 새로고침해 주세요.';
    }
  }

  // 같은 제품이 이미 물건으로 있으면 거기에 붙일 수 있게.
  function itemForProduct(productKey) {
    for (const item of items) {
      const p = products.get(item.product_id);
      if (p && p.product_key === productKey) return item;
    }
    return null;
  }

  function renderTabs() {
    const counts = {pending: 0, ignored: 0};
    for (const r of sources) if (r.review in counts) counts[r.review]++;
    const defs = [['pending', `확인할 후보 ${counts.pending}`], ['items', `내 물건 ${items.length}`], ['ignored', `무시함 ${counts.ignored}`]];
    tabs.replaceChildren(...defs.map(([key, label]) => {
      const b = button(label, 'chip');
      b.setAttribute('role', 'tab');
      b.setAttribute('aria-selected', String(tab === key));
      b.onclick = () => { tab = key; shown = SHOW; render(); };
      return b;
    }));
  }

  function groupCard(g, ignoredTab) {
    const card = el('article', null, 'items-card');
    card.append(el('h2', g.name));
    const meta = [g.sources.map(s => SOURCE_LABEL.get(s) ?? s).join('·'),
      g.count > 1 ? `${g.count}번 삼` : null,
      g.lastDay ? (g.count > 1 && g.firstDay !== g.lastDay ? `${g.firstDay} ~ ${g.lastDay}` : g.lastDay) : '날짜 없음',
      money(g.total, g.currency)].filter(Boolean);
    card.append(el('p', meta.join(' · '), 'items-meta'));
    if (g.detail) card.append(el('p', g.detail, 'items-detail'));
    if (g.basis === 'name_match' && g.count > 1) card.append(el('p', '이름이 같아서 묶었어요. 다른 물건이면 따로 받으세요.', 'items-note'));
    const actions = el('div', null, 'items-actions');
    if (ignoredTab) {
      const undo = button('되돌리기');
      undo.onclick = () => setReview(g.ids, 'pending', undo);
      actions.append(undo);
    } else {
      const kind = select(KINDS, defaultKind(g), '종류');
      const accept = button('물건으로 받기', 'button items-accept');
      accept.onclick = () => acceptGroup(g, kind.value, null, accept);
      actions.append(kind, accept);
      const existing = itemForProduct(g.key);
      if (existing) {
        const attach = button('기존 물건에 붙이기');
        attach.onclick = () => acceptGroup(g, null, existing.id, attach);
        actions.append(attach);
      }
      if (g.count > 1) {
        const split = button('한 줄씩 보기');
        split.onclick = () => card.replaceWith(...g.rows.map(r => groupCard(groupCandidates([{...r, product_key:'row:' + r.id}])[0], false)));
        actions.append(split);
      }
      const ignore = button('무시');
      ignore.onclick = () => setReview(g.ids, 'ignored', ignore);
      actions.append(ignore);
    }
    card.append(actions);
    return card;
  }

  function itemCard(item) {
    const card = el('article', null, 'items-card');
    card.append(el('h2', item.name));
    const sum = summary.get(item.id);
    const meta = [KIND_LABEL.get(item.kind), item.qty && Number(item.qty) !== 1 ? `수량 ${Number(item.qty)}` : null,
      kstDay(item.acquired_at), sum && sum.purchases > 1 ? `${sum.purchases}번 삼 · 마지막 ${kstDay(sum.last_bought)}` : null,
      money(sum?.total_paid ?? item.paid_amount, item.currency)].filter(Boolean);
    card.append(el('p', meta.join(' · '), 'items-meta'));
    const edit = el('div', null, 'items-actions');
    const state = select(STATES, item.state, '상태');
    const place = el('input', null, 'control');
    place.placeholder = '위치';
    place.setAttribute('aria-label', '위치');
    place.value = item.location ?? '';
    place.maxLength = 80;
    const save = async (patch, control) => {
      control.disabled = true;
      try {
        await run(client.from('items').update(patch).eq('id', item.id).abortSignal(signal));
        Object.assign(item, patch);
        status.textContent = `${item.name}: 저장했습니다.`;
      } catch { if (!signal.aborted) status.textContent = '저장하지 못했습니다. 다시 시도해 주세요.'; }
      finally { control.disabled = false; }
    };
    state.onchange = () => save({state: state.value}, state);
    place.onchange = () => save({location: place.value.trim() || null}, place);
    edit.append(state, place);
    card.append(edit);
    return card;
  }

  async function acceptGroup(g, kind, itemId, control) {
    control.disabled = true;
    try {
      await run(client.rpc('item_accept', {p_source_ids: g.ids, p_item_id: itemId, p_name: null, p_kind: kind}).abortSignal(signal));
      status.textContent = `${g.name}: ${itemId ? '기존 물건에 붙였습니다.' : '물건으로 받았습니다.'}`;
      await load();
    } catch {
      if (!signal.aborted) { status.textContent = '받지 못했습니다. 이미 처리된 줄인지 새로고침해서 확인해 주세요.'; control.disabled = false; }
    }
  }

  async function setReview(ids, review, control) {
    control.disabled = true;
    try {
      await run(client.rpc('item_set_review', {p_source_ids: ids, p_review: review}).abortSignal(signal));
      for (const r of sources) if (ids.includes(r.id)) r.review = review;
      status.textContent = review === 'ignored' ? '무시했습니다. "무시함"에서 되돌릴 수 있어요.' : '확인할 후보로 되돌렸습니다.';
      render();
    } catch {
      if (!signal.aborted) { status.textContent = '바꾸지 못했습니다. 다시 시도해 주세요.'; control.disabled = false; }
    }
  }

  function render() {
    renderTabs();
    sourcePick.hidden = tab === 'items';
    let cards;
    if (tab === 'items') {
      const q = query.trim().toLowerCase();
      const hits = items.filter(i => !q || [i.name, i.location, i.note].some(t => String(t ?? '').toLowerCase().includes(q)));
      cards = hits.slice(0, shown).map(itemCard);
      more.hidden = hits.length <= shown;
      if (!hits.length) cards = [el('p', items.length ? '찾는 물건이 없습니다.' : '아직 받은 물건이 없습니다. "확인할 후보"에서 받으면 여기에 모입니다.', 'workspace-empty')];
    } else {
      const groups = groupCandidates(sources.filter(r => r.review === tab)).filter(g => matches(g, query, source));
      cards = groups.slice(0, shown).map(g => groupCard(g, tab === 'ignored'));
      more.hidden = groups.length <= shown;
      if (!groups.length) cards = [el('p', tab === 'ignored' ? '무시한 후보가 없습니다.' : '확인할 후보가 없습니다.', 'workspace-empty')];
    }
    list.replaceChildren(...cards);
  }

  let timer;
  search.oninput = () => { clearTimeout(timer); timer = setTimeout(() => { query = search.value; shown = SHOW; render(); }, 200); };
  sourcePick.onchange = () => { source = sourcePick.value; shown = SHOW; render(); };
  more.onclick = () => { shown += SHOW; render(); };
  void load();
  return {element: root, dispose() { clearTimeout(timer); controller.abort(); }};
}
