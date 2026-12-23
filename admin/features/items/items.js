import {CATEGORIES, KINDS, KIND_LABEL, SOURCE_LABEL, sizeLine, positiveOrNull, haveOf, packCount, unpackPieces, eventText, quickDays, kstStamp, sourceLabel, sourceFacts, itemTab, SORTS, sortByTime, latestResearch, safeUrl, splitCount, warrantyUntil, defaultKind, groupCandidates, itemMatches, kstDay, matches, money, optionText, splitList} from './items-logic.js';
import {page, pageHead, card as uiCard, chips, controls, filter, searchBox, sorter, status as uiStatus, addButton} from '../../design/ui.js';

// 물건 대장 v0: 구매 줄(item_sources)을 확인해서 내 물건(items)으로 받는 화면.
function el(tag, text, className) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}
function field(label, control) {
  const wrap = el('label', null, 'field items-field');
  wrap.append(label, control);
  return wrap;
}
function textInput(value, max) {
  const input = el('input', null, 'control');
  input.value = value ?? '';
  if (max) input.maxLength = max;
  return input;
}
function button(text, className = 'button') {
  const b = el('button', text, className);
  b.type = 'button';
  return b;
}
// 소유 / 소유하지 않음 / 인식하지 않음: 한 줄로 붙은 세 칸. 누른 칸(또는 primary)만 채운다.
const DECIDE = [['have', '소유'], ['gone', '소유하지 않음'], ['ignored', '인식하지 않음']];
const DECIDE_TITLE = {
  have: '지금 가지고 있어요.',
  gone: '샀지만 지금은 없어요(선물·버림·다 씀 등).',
  ignored: '물건으로 치지 않아요(배달 음식·서비스 등).',
};
function decideGroup({current = null, primary = null, onPick}) {
  const group = el('div', null, 'items-decide');
  group.setAttribute('role', 'group');
  group.setAttribute('aria-label', '소유 여부');
  for (const [value, text] of DECIDE) {
    const b = button(text, 'items-decide-btn');
    b.dataset.value = value;
    b.title = DECIDE_TITLE[value];
    if (current) b.setAttribute('aria-pressed', String(value === current));
    if (value === primary) b.dataset.primary = '';
    b.onclick = () => { if (value !== current) onPick(value, group); };
    group.append(b);
  }
  return group;
}
function setBusy(group, busy) {
  for (const b of group.querySelectorAll('button')) b.disabled = busy;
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

const CANDIDATES_URL = 'https://fdlkifewgzkaadplfxmp.supabase.co/functions/v1/item-candidates';
const SYNC_KEY = 'data-notes-items-candidates-full-v1';

export function mountItems(client) {
  const controller = new AbortController();
  const signal = controller.signal;
  let tab = 'pending', query = '', source = 'all', category = 'all', sort = 'newest', shown = SHOW;
  let sources = [], items = [], links = new Map(), events = new Map(),  summary = new Map(), products = new Map(), productsByKey = new Map(), research = new Map();

  const root = page({className:'items-view'});
  // 구매 기록이 없는 물건을 바로 등록. 이름과 종류만 받는다.
  const addOpen = addButton('물건 직접 등록');
  const addForm = el('form', null, 'items-actions items-add');
  addForm.hidden = true;
  const addName = textInput('', 300);
  addName.placeholder = '물건 이름';
  addName.setAttribute('aria-label', '물건 이름');
  addName.required = true;
  const addKind = select(KINDS, 'durable', '종류');
  const addSave = button('등록', 'button items-accept');
  addSave.type = 'submit';
  const addCancel = button('취소');
  addForm.append(addName, addKind, addSave, addCancel);
  addOpen.onclick = () => { addForm.hidden = false; addOpen.hidden = true; addName.focus(); };
  addCancel.onclick = () => { addForm.hidden = true; addOpen.hidden = false; addName.value = ''; };
  const head = pageHead('물건', {actions:[addOpen]});
  const TAB_KEYS = ['pending', 'have', 'consumable', 'gone', 'ignored'];
  const tabs = chips(TAB_KEYS.map(value => ({value, label:value})), {selected:tab, label:'물건 분류', tabs:true, onChange:value => { tab = value; shown = SHOW; render(); }});
  tabs.element.classList.add('items-tabs');
  tabs.element.hidden = true; // 첫 목록을 읽기 전에는 숫자가 없어서 숨긴다
  const search = searchBox('물건');
  const picks = filter({onReset:() => { source = category = 'all'; shown = SHOW; render(); }});
  const sortPick = sorter(SORTS, {value:sort});
  const tools = controls(search, picks.element, sortPick.element);
  function drawFilter() {
    const options = (choices, chosen) => choices.map(([value, label]) => ({value, label, pressed:value === chosen}));
    picks.set([
      {label:'출처', active:source !== 'all', onPick:value => { source = value; shown = SHOW; render(); },
        options:options([['all', '전체'], ...[...SOURCE_LABEL].filter(([k]) => k !== 'manual')], source)},
      {label:'분류', active:category !== 'all', onPick:value => { category = value; shown = SHOW; render(); },
        options:options([['all', '전체'], ...CATEGORIES.map(c => [c, c])], category)},
    ]);
  }
  const status = uiStatus().element;
  status.classList.add('items-status');
  // 방금 한 일의 실제 날짜를 바로 넣는 줄(오늘·어제·그제·날짜 고르기).
  const whenBar = el('div', null, 'items-when');
  whenBar.hidden = true;
  const list = el('div', null, 'items-list');
  const more = button('더 보기', 'button items-more');
  const body = uiCard(null, {className:'items-body'});
  // 카드 첫 줄: 검색·필터·정렬·등록(+). 등록 칸은 그 바로 아래에서 열린다.
  tools.classList.add('ui-card-top');
  tools.append(head.actions);
  body.append(tools, addForm, tabs.element, status, whenBar, list, more);
  root.append(head.element, body);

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

  // hojin-dw의 새 구매 줄을 받아 item_sources에 넣기. 처음 한 번은 전부, 그다음은 마지막 줄 60일 전부터.
  async function syncCandidates() {
    try {
      const {data} = await client.auth.getSession();
      const token = data?.session?.access_token;
      if (!token) return 0;
      const full = localStorage.getItem(SYNC_KEY) === '1';
      let after = null;
      if (full) {
        const last = await run(client.from('item_sources').select('ordered_at').order('ordered_at', {ascending:false, nullsFirst:false}).limit(1).abortSignal(signal));
        const t = Date.parse(last?.[0]?.ordered_at ?? '');
        after = Number.isFinite(t) ? new Date(t - 60 * 86400000).toISOString() : null;
      }
      const response = await fetch(CANDIDATES_URL, {
        method:'POST', signal, cache:'no-store',
        headers:{'Content-Type':'application/json', Authorization:'Bearer ' + token},
        body:JSON.stringify({after}),
      });
      if (!response.ok) return 0;
      const {rows} = await response.json();
      let changed = 0;
      for (let i = 0; i < (rows?.length ?? 0); i += 1000) {
        changed += await run(client.rpc('item_import', {p_rows: rows.slice(i, i + 1000)}).abortSignal(signal)) ?? 0;
      }
      localStorage.setItem(SYNC_KEY, '1');
      return changed;
    } catch (error) {
      if (signal.aborted) throw error;
      return 0;
    }
  }

  const ITEM_COLUMNS = 'id,product_id,name,kind,qty,unit,have,gone_reason,owned_on,owned_marked_at,tags,warranty_until,reorder_every_days,acquired_at,paid_amount,currency,note,updated_at';
  const PRODUCT_COLUMNS = 'id,product_key,key_basis,name,short_name,aliases,category,subcategory,tags,description,model,kind_hint,enrich_status,enrich_basis,enrich_note,size_value,size_unit,pack_count,inner_count';
  // 물건 이력(item_events): item_id → [이력], 기록한 때 최신이 앞.
  const EVENT_COLUMNS = 'id,item_id,kind,detail,happened_on,recorded_at,updated_at';
  function groupEvents(rows) {
    const out = new Map();
    for (const e of rows) {
      if (!out.has(e.item_id)) out.set(e.item_id, []);
      out.get(e.item_id).push(e);
    }
    for (const list of out.values()) list.sort((a, b) => String(b.recorded_at).localeCompare(String(a.recorded_at)));
    return out;
  }
  const readEvents = async () => groupEvents(await readAll('item_events', EVENT_COLUMNS));
  async function reloadEvents(itemId) {
    const rows = await run(client.from('item_events').select(EVENT_COLUMNS).eq('item_id', itemId).abortSignal(signal));
    events.set(itemId, groupEvents(rows).get(itemId) ?? []);
    return events.get(itemId);
  }

  // 물건 하나에 붙은 구매 줄(item_source_links): item_id → [source_id].
  async function readLinks() {
    const out = new Map();
    for (const r of await readAll('item_source_links', 'item_id,source_id')) {
      if (!out.has(r.item_id)) out.set(r.item_id, []);
      out.get(r.item_id).push(r.source_id);
    }
    return out;
  }
  const readSources = () => readAll('item_sources', 'id,source,platform,order_key,ordered_at,product_name,product_detail,qty,line_amount,currency,delivered_at,product_key,product_key_basis,times_bought,review', q => q.order('ordered_at', {ascending:false, nullsFirst:false}));
  function setProducts(p) {
    products = new Map(p.map(r => [r.id, r]));
    productsByKey = new Map(p.map(r => [r.product_key, r]));
  }

  // 화면을 열 때: 목록부터 보여 주고, 새 구매 줄 받아 오기는 뒤에서 한 번만.
  async function load() {
    status.textContent = '불러오는 중…';
    try {
      const [s, i, sum, p, rs, ln, ev] = await Promise.all([
        readSources(),
        readAll('items', ITEM_COLUMNS, q => q.order('acquired_at', {ascending:false, nullsFirst:false})),
        readAll('item_purchase_summary', 'item_id,purchases,total_paid,last_bought,last_delivered,options'),
        readAll('item_products', PRODUCT_COLUMNS),
        readAll('item_research', 'id,product_id,item_id,status,summary,facts,sources,note,requested_at,researched_at'),
        readLinks(),
        readEvents(),
      ]);
      if (signal.aborted) return;
      sources = s; items = i; links = ln; events = ev;
      summary = new Map(sum.map(r => [r.item_id, r]));
      setProducts(p);
      research = latestResearch(rs);
      status.textContent = '';
      render();
    } catch {
      if (!signal.aborted) status.textContent = '물건 목록을 불러오지 못했습니다. 새로고침해 주세요.';
      return;
    }
    try {
      const changed = await syncCandidates();
      if (signal.aborted || !changed) return;
      const [s, p] = await Promise.all([readSources(), readAll('item_products', PRODUCT_COLUMNS)]);
      if (signal.aborted) return;
      // 그사이 누른 것(아직 저장 중인 줄)은 화면 상태를 지킨다.
      const local = new Map(sources.map(r => [r.id, r.review]));
      sources = s.map(r => pendingIds.has(r.id) ? {...r, review: local.get(r.id) ?? r.review} : r);
      setProducts(p);
      if (!failedSince) status.textContent = `새 구매 줄 ${changed}개를 받았습니다.`;
      render();
    } catch {}
  }

  // 받은 뒤 내 물건 목록만 조용히 새로 읽기(후보 받아 오기는 다시 돌리지 않는다).
  let itemsStale = false;
  async function reloadItems() {
    const [i, sum, p, ln, ev] = await Promise.all([
      readAll('items', ITEM_COLUMNS, q => q.order('acquired_at', {ascending:false, nullsFirst:false})),
      readAll('item_purchase_summary', 'item_id,purchases,total_paid,last_bought,last_delivered,options'),
      readAll('item_products', PRODUCT_COLUMNS),
      readLinks(),
      readEvents(),
    ]);
    if (signal.aborted) return;
    items = i; links = ln; events = ev;
    summary = new Map(sum.map(r => [r.item_id, r]));
    setProducts(p);
    itemsStale = false;
    render();
  }

  // 누른 것은 화면에서 바로 빼고, 저장은 차례대로 뒤에서. 실패하면 되돌리고 알린다.
  const pendingIds = new Set();
  let failedSince = false;
  let queue = Promise.resolve();
  let waiting = 0;
  function enqueue(rows, nextReview, op, failText) {
    const prev = rows.map(r => [r, r.review]);
    for (const r of rows) { r.review = nextReview; pendingIds.add(r.id); }
    waiting++;
    render();
    queue = queue.then(async () => {
      try {
        await run(op().abortSignal(signal));
        if (nextReview === 'accepted') itemsStale = true;
      } catch {
        if (signal.aborted) return;
        for (const [r, review] of prev) r.review = review;
        failedSince = true;
        status.textContent = failText;
        render();
      } finally {
        for (const r of rows) pendingIds.delete(r.id);
        waiting--;
        if (!waiting && itemsStale && !signal.aborted) reloadItems().catch(() => {});
      }
    });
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
    const byTab = {have: 0, consumable: 0, gone: 0};
    for (const i of items) byTab[itemTab(i)]++;
    const labels = {pending:`후보 ${counts.pending}`, have:`소유 ${byTab.have}`, consumable:`소비재 ${byTab.consumable}`, gone:`소유하지 않음 ${byTab.gone}`, ignored:`인식하지 않음 ${counts.ignored}`};
    // 칩은 그대로 두고 숫자만 바꾼다(누른 칩의 포커스가 남게).
    for (const node of tabs.element.children) node.textContent = labels[node.dataset.value];
    tabs.set(tab);
    tabs.element.hidden = false;
  }

  // 카드 머리: 이름, (다르면) 원래 이름 한 줄.
  function cardHead(title, originalName) {
    const out = [el('h2', title)];
    if (originalName && originalName !== title) {
      const o = el('p', originalName, 'items-original');
      o.title = originalName;
      out.push(o);
    }
    return out;
  }

  // 정보 칸: 이름표 위에 값. [이름, 값] 중 빈 값은 뺀다.
  function facts(pairs) {
    const dl = el('dl', null, 'items-facts');
    for (const [k, v] of pairs) {
      if (v == null || String(v).trim() === '') continue;
      const cell = el('div', null, 'items-fact');
      cell.append(el('dt', k), el('dd', String(v)));
      dl.append(cell);
    }
    return dl.childNodes.length ? [dl] : [];
  }

  // 제품 보강 값 중 칸으로 보여 줄 것: 분류, 크기.
  function productFacts(product) {
    if (!product) return [];
    const cat = product.subcategory ? `${product.subcategory} · ${product.category ?? ''}`.replace(/ · $/, '') : product.category;
    return [['분류', cat], ['크기', sizeLine(product)]];
  }

  // 설명, 제안 표시, 제품 태그, 내 태그를 한 줄 꼬리표로.
  function tagRow(product, mine = []) {
    const row = el('p', null, 'items-tags');
    if (product?.enrich_status === 'suggested') {
      const badge = el('span', product.enrich_basis === 'web' ? '제안 · 검색 확인' : '제안', 'items-badge');
      badge.title = '자동으로 채운 값이에요. 받거나 고치면 확정됩니다.';
      row.append(badge);
    }
    row.append(...(product?.tags ?? []).map(t => el('span', t, 'items-tag')));
    row.append(...mine.map(t => el('span', '# ' + t, 'items-tag items-tag-mine')));
    const out = [];
    if (product?.description) out.push(el('p', product.description, 'items-detail'));
    if (row.childNodes.length) out.push(row);
    return out;
  }

  // 실제 날짜 고르기: 오늘·어제·그제 한 번에, 다른 날은 날짜 칸.
  function datePicker(current, onPick) {
    const row = el('span', null, 'items-datepick');
    for (const [label, day] of quickDays()) {
      const b = button(label, 'items-datepick-btn');
      b.title = day;
      if (day === current) b.setAttribute('aria-pressed', 'true');
      b.onclick = () => onPick(day, row);
      row.append(b);
    }
    const input = el('input', null, 'items-datepick-input');
    input.type = 'date';
    input.value = current ?? '';
    input.max = quickDays()[0][1];
    input.setAttribute('aria-label', '실제 날짜');
    input.onchange = () => { if (input.value) onPick(input.value, row); };
    row.append(input);
    return row;
  }

  async function setHappened(e, day, control) {
    for (const b of control.querySelectorAll('button,input')) b.disabled = true;
    try {
      const rows = await run(client.from('item_events').update({happened_on: day}).eq('id', e.id).select(EVENT_COLUMNS).abortSignal(signal));
      Object.assign(e, rows[0] ?? {happened_on: day});
      return true;
    } catch {
      if (!signal.aborted) status.textContent = '실제 날짜를 넣지 못했습니다. 다시 시도해 주세요.';
      for (const b of control.querySelectorAll('button,input')) b.disabled = false;
      return false;
    }
  }

  // 방금 남은 이력(kind)의 실제 날짜를 위 줄에서 바로 넣게 한다.
  async function askWhen(item, kind) {
    try {
      const list = await reloadEvents(item.id);
      const e = list.find(x => x.kind === kind);
      if (!e || signal.aborted) return;
      whenBar.replaceChildren(el('span', `${item.name}: ${eventText(e)}, 실제로 언제였나요?`, 'items-when-text'),
        datePicker(null, async (day, row) => { if (await setHappened(e, day, row)) { whenBar.hidden = true; status.textContent = `${item.name}: 실제 날짜 ${day}로 남겼습니다.`; render(); } }));
      const skip = button('나중에', 'items-datepick-btn');
      skip.onclick = () => { whenBar.hidden = true; };
      whenBar.append(skip);
      whenBar.hidden = false;
      render();
    } catch {}
  }

  // 물건 이력: 실제 날짜 | 무엇 | 기록한 때·날짜 고친 때. 실제 날짜가 없으면 바로 고르기.
  function historyList(item) {
    const list = events.get(item.id) ?? [];
    if (!list.length) return el('p', '이력이 없습니다.', 'items-meta');
    const ol = el('ol', null, 'items-history-list');
    for (const e of list) {
      const li = el('li', null, 'items-history-row');
      const when = el('div', null, 'items-history-when');
      const metaText = () => `기록 ${kstStamp(e.recorded_at)}${e.updated_at ? ` · 날짜 고침 ${kstStamp(e.updated_at)}` : ''}`;
      const meta = el('span', metaText(), 'items-history-meta');
      const fill = () => {
        when.replaceChildren();
        if (e.happened_on) {
          const b = button(e.happened_on, 'items-history-day');
          b.title = '실제 날짜 바꾸기';
          b.onclick = () => when.replaceChildren(datePicker(e.happened_on, async (day, row) => { if (await setHappened(e, day, row)) { fill(); meta.textContent = metaText(); } }));
          when.append(b);
        } else {
          when.append(el('span', '날짜 모름', 'items-history-none'),
            datePicker(null, async (day, row) => { if (await setHappened(e, day, row)) { fill(); meta.textContent = metaText(); } }));
        }
      };
      fill();
      const what = el('div', null, 'items-history-what');
      what.append(el('span', eventText(e)), meta);
      li.append(when, what);
      ol.append(li);
    }
    return ol;
  }

  // 상세: 팝업 하나에 정보 칸, 꼬리표, 출처(구매 줄 전부), 조사, 이력. 고치기는 여기서도 연다.
  function openDetail(item, card) {
    if (root.querySelector('.items-dialog[open]')) return;
    const product = products.get(item.product_id);
    const dialog = el('dialog', null, 'items-dialog items-detail');
    dialog.setAttribute('aria-label', '상세');
    const close = () => { dialog.close(); dialog.remove(); };
    dialog.onclose = () => dialog.remove();
    dialog.onclick = event => { if (event.target === dialog) close(); };
    const head = el('div', null, 'items-dialog-head');
    head.append(...cardHead(product?.short_name || item.name, item.name));
    const body = el('div', null, 'items-detail-body');
    const section = (title, ...nodes) => { const sec = el('section', null, 'items-detail-section'); sec.append(el('h3', title), ...nodes); return sec; };
    body.append(...facts(itemFacts(item, product)), ...tagRow(product, item.tags ?? []));
    const mySources = sortByTime((links.get(item.id) ?? []).map(id => sourceById.get(id)).filter(Boolean), r => r.ordered_at);
    if (mySources.length) body.append(section(`출처 ${mySources.length}`, ...mySources.map(r => {
      const box = el('div', null, 'items-detail-source');
      const dl = el('dl', null, 'items-from-detail');
      dl.append(...sourceFacts(r).map(([k, v]) => { const d = el('div', null, WIDE.has(k) || k === '받은 곳' ? 'items-fact items-fact-wide' : 'items-fact'); d.append(el('dt', k), el('dd', v)); return d; }));
      box.append(dl);
      return box;
    })));
    const research = researchBlock(product, item);
    if (research.length) body.append(section('조사', ...research));
    const missing = (events.get(item.id) ?? []).filter(e => !e.happened_on).length;
    body.append(section(`이력${missing ? ` · 날짜 모름 ${missing}` : ''}`, historyList(item)));
    const foot = el('div', null, 'items-actions items-dialog-foot');
    if (product) {
      const edit = button('고치기');
      edit.onclick = () => { close(); productEditor(product, card, render, item); };
      foot.append(edit);
    }
    const done = button('닫기');
    done.onclick = close;
    foot.append(done);
    dialog.append(head, body, foot);
    root.append(dialog);
    dialog.showModal();
    void reloadEvents(item.id).then(() => {
      const sec = body.querySelector('.items-detail-section:last-child');
      if (!sec || !dialog.open) return;
      const n = (events.get(item.id) ?? []).filter(e => !e.happened_on).length;
      sec.replaceChildren(el('h3', `이력${n ? ` · 날짜 모름 ${n}` : ''}`), historyList(item));
    }).catch(() => {});
  }

  // 물건 카드와 상세에 같이 쓰는 정보 칸.
  function itemFacts(item, product) {
    const sum = summary.get(item.id);
    const bought = sum?.last_bought ?? item.acquired_at;
    const paid = sum?.total_paid ?? item.paid_amount;
    return [...productFacts(product),
      ['종류', KIND_LABEL.get(item.kind)],
      ['수량', item.qty && Number(item.qty) !== 1 ? `${+Number(item.qty)}${item.unit || '개'}` : ''],
      ['금액', paid == null ? '' : money(paid, item.currency)],
      ['주문한 날', sum && sum.purchases > 1 ? `${kstDay(bought)} · ${sum.purchases}번` : kstDay(bought)],
      ['받은 날', kstDay(sum?.last_delivered)],
      ['직접 적은 날', item.owned_on ? String(item.owned_on).slice(0, 10) : ''],
      ['옵션', sum?.options?.length ? sum.options.join(' · ') : ''],
      ['없는 사유', haveOf(item) === 'gone' ? item.gone_reason : ''],
    ];
  }

  const WIDE = new Set(['상품명', '옵션']);
  // 출처 칩: 구매 줄마다 하나. 누르면 그 줄의 내용이 아래에 펼쳐진다(다시 누르면 접힘).
  function sourceBlock(rows) {
    if (!rows.length) return [];
    const wrap = el('div', null, 'items-from');
    const chipsRow = el('div', null, 'items-from-chips');
    const panel = el('dl', null, 'items-from-detail');
    panel.hidden = true;
    let open = null;
    for (const r of sortByTime(rows, x => x.ordered_at, 'newest')) {
      const day = kstDay(r.ordered_at);
      const chip = button(day ? `${sourceLabel(r)} · ${day}` : sourceLabel(r), 'items-from-chip');
      chip.setAttribute('aria-expanded', 'false');
      chip.onclick = () => {
        for (const c of chipsRow.children) c.setAttribute('aria-expanded', 'false');
        if (open === r.id) { open = null; panel.hidden = true; return; }
        open = r.id;
        chip.setAttribute('aria-expanded', 'true');
        panel.replaceChildren(...sourceFacts(r).filter(([k]) => k !== '받은 곳').map(([k, v]) => { const d = el('div', null, WIDE.has(k) ? 'items-fact items-fact-wide' : 'items-fact'); d.append(el('dt', k), el('dd', v)); return d; }));
        panel.hidden = false;
      };
      chipsRow.append(chip);
    }
    wrap.append(chipsRow, panel);
    return [wrap];
  }

  // 고치기: 팝업(dialog). Esc·취소·바깥 누르면 닫힌다.
  function productEditor(product, card, after, item = null) {
    const dialog = el('dialog', null, 'items-dialog');
    dialog.setAttribute('aria-label', '고치기');
    const form = el('form', null, 'items-edit');
    const shortName = textInput(product.short_name ?? product.name, 80);
    const aliases = textInput((product.aliases ?? []).join(', '));
    const cat = select([['', '분류 없음'], ...CATEGORIES.map(c => [c, c])], product.category ?? '', '분류');
    const sub = textInput(product.subcategory, 40);
    const tags = textInput((product.tags ?? []).join(', '));
    const desc = textInput(product.description, 300);
    const model = textInput(product.model, 120);
    // 물건 카드에서 열면 종류는 이 물건의 종류(바꾸면 소유·소비재 탭도 같이 옮겨진다).
    const kind = select(KINDS, (item ? item.kind : product.kind_hint) ?? 'durable', '종류');
    const sizeValue = textInput(product.size_value != null ? String(+Number(product.size_value)) : '', 12);
    sizeValue.inputMode = 'decimal';
    const sizeUnit = select([['g', 'g'], ['ml', 'ml']], product.size_unit ?? 'g', '단위');
    const packCount = textInput(product.pack_count != null ? String(+Number(product.pack_count)) : '', 8);
    packCount.inputMode = 'numeric';
    const innerCount = textInput(product.inner_count != null ? String(+Number(product.inner_count)) : '', 8);
    innerCount.inputMode = 'numeric';
    form.append(field('짧은 이름', shortName), field('다른 이름(쉼표로)', aliases), field('분류', cat), field('품목', sub),
      field('크기(g·ml로)', sizeValue), field('단위', sizeUnit), field('묶음 수(개)', packCount), field('한 묶음 안 개수', innerCount),
      field('태그(쉼표로)', tags), field('설명', desc), field('브랜드·모델', model), field('종류', kind));
    // 물건 카드에서 열면 이 물건만의 칸(없는 사유·내 태그)도 같이 고친다.
    const reason = item ? textInput(item.gone_reason, 200) : null;
    const myTags = item ? textInput((item.tags ?? []).join(', ')) : null;
    const ownedOn = item ? textInput(item.owned_on ? String(item.owned_on).slice(0, 10) : '') : null;
    if (ownedOn) ownedOn.type = 'date';
    if (item) form.append(field('소유한 날(직접 입력)', ownedOn), field('없는 사유', reason), field('내 태그(쉼표로)', myTags));
    const save = button('저장', 'button items-accept');
    save.type = 'submit';
    const cancel = button('취소');
    const row = el('div', null, 'items-actions');
    row.append(save, cancel);
    form.append(row);
    const close = () => { dialog.close(); dialog.remove(); };
    cancel.onclick = close;
    dialog.onclose = () => dialog.remove();
    dialog.onclick = event => { if (event.target === dialog) close(); };
    form.onsubmit = async event => {
      event.preventDefault();
      const name = shortName.value.trim();
      if (!name) { shortName.focus(); return; }
      const nums = [[sizeValue, positiveOrNull(sizeValue.value)], [packCount, positiveOrNull(packCount.value)], [innerCount, positiveOrNull(innerCount.value)]];
      const bad = nums.find(([, v]) => v === undefined);
      if (bad) { status.textContent = '크기와 개수는 0보다 큰 숫자로 적어 주세요.'; bad[0].focus(); return; }
      const [sv, pc, ic] = nums.map(([, v]) => v);
      const patch = {
        short_name: name.slice(0, 80), aliases: splitList(aliases.value), category: cat.value || null,
        subcategory: sub.value.trim() || null, tags: splitList(tags.value), description: desc.value.trim() || null,
        model: model.value.trim() || null, kind_hint: kind.value, enrich_status: 'confirmed', enrich_basis: 'user',
        size_value: sv, size_unit: sv == null ? null : sizeUnit.value, pack_count: pc, inner_count: ic,
      };
      save.disabled = true;
      try {
        await run(client.from('item_products').update(patch).eq('id', product.id).abortSignal(signal));
        Object.assign(product, patch);
        if (item) {
          const itemPatch = {kind: kind.value, owned_on: ownedOn.value || null, gone_reason: reason.value.trim() || null, tags: splitList(myTags.value)};
          const kindChanged = item.kind !== itemPatch.kind;
          await run(client.from('items').update(itemPatch).eq('id', item.id).abortSignal(signal));
          Object.assign(item, itemPatch);
          if (kindChanged) void askWhen(item, 'kind');
          else void reloadEvents(item.id).then(() => render()).catch(() => {});
        }
        status.textContent = `${name}: 저장했습니다.`;
        close();
        after();
      } catch {
        if (!signal.aborted) { status.textContent = '저장하지 못했습니다. 다시 시도해 주세요.'; save.disabled = false; }
      }
    };
    const head = el('div', null, 'items-dialog-head');
    head.append(el('h2', product.short_name ?? product.name), ...(item && item.name !== (product.short_name ?? product.name) ? [el('p', item.name, 'items-original')] : []));
    dialog.append(head, form);
    root.append(dialog);
    dialog.showModal();
    shortName.focus();
  }

  async function confirmProduct(product, control) {
    control.disabled = true;
    try {
      await run(client.from('item_products').update({enrich_status: 'confirmed'}).eq('id', product.id).abortSignal(signal));
      product.enrich_status = 'confirmed';
      status.textContent = `${product.short_name ?? product.name}: 확정했습니다.`;
      render();
    } catch {
      if (!signal.aborted) { status.textContent = '확정하지 못했습니다. 다시 시도해 주세요.'; control.disabled = false; }
    }
  }

  // 조사: 요청 버튼, 요청 표시, 끝난 조사 보기(내 물건이면 보증 끝 날·다시 살 주기 넣기).
  async function requestResearch(product, item, control) {
    control.disabled = true;
    try {
      const rows = await run(client.from('item_research').insert({product_id: product.id, item_id: item?.id ?? null})
        .select('id,product_id,item_id,status,summary,facts,sources,note,requested_at,researched_at').abortSignal(signal));
      research.set(product.id, rows[0]);
      status.textContent = `${product.short_name ?? product.name}: 조사를 요청했습니다.`;
      render();
    } catch {
      if (!signal.aborted) { status.textContent = '조사를 요청하지 못했습니다. 이미 요청한 제품인지 새로고침해 확인해 주세요.'; control.disabled = false; }
    }
  }

  function researchBlock(product, item) {
    const r = product ? research.get(product.id) : null;
    if (!r || r.status !== 'done') return r?.status === 'requested' ? [el('p', '조사 요청됨 · ' + kstDay(r.requested_at), 'items-meta items-research-wait')] : [];
    const box = el('details', null, 'items-research');
    box.append(el('summary', `조사 결과 · ${kstDay(r.researched_at)}`));
    if (r.summary) box.append(el('p', r.summary));
    const f = r.facts ?? {};
    if (Array.isArray(f.spec) && f.spec.length) {
      const dl = el('dl', null, 'items-spec');
      for (const row of f.spec) dl.append(el('dt', row.label), el('dd', row.value));
      box.append(dl);
    }
    if (f.care) box.append(el('p', '관리: ' + f.care));
    for (const c of f.consumables ?? []) box.append(el('p', `소모품: ${c.name}${c.every_days ? ` · ${c.every_days}일마다` : ''}${c.note ? ` · ${c.note}` : ''}`));
    if (f.warranty_months) box.append(el('p', `보증: ${f.warranty_months}개월`));
    if (f.price?.amount) box.append(el('p', `가격: ${money(f.price.amount, f.price.currency)} · ${f.price.where ?? ''} · ${f.price.checked_at ?? ''} 기준`));
    if (f.recall) box.append(el('p', '리콜: ' + f.recall));
    const links = (r.sources ?? []).map(src => ({...src, href: safeUrl(src.url)})).filter(src => src.href);
    if (links.length) {
      const ul = el('ul', null, 'items-sources');
      for (const src of links) {
        const a = el('a', src.title || src.href);
        a.href = src.href; a.target = '_blank'; a.rel = 'noopener noreferrer';
        const li = el('li'); li.append(a, src.checked_at ? ` · ${src.checked_at}` : ''); ul.append(li);
      }
      box.append(ul);
    }
    if (item) {
      const until = warrantyUntil(item.acquired_at, f.warranty_months);
      const row = el('div', null, 'items-actions');
      if (until && !item.warranty_until) {
        const b = button(`보증 끝 날 넣기(${until})`);
        b.onclick = () => saveItem(item, {warranty_until: until}, b);
        row.append(b);
      }
      const every = (f.consumables ?? []).find(c => Number.isInteger(c.every_days))?.every_days;
      if (every && !item.reorder_every_days) {
        const b = button(`다시 살 주기 ${every}일 넣기`);
        b.onclick = () => saveItem(item, {reorder_every_days: every}, b);
        row.append(b);
      }
      if (row.childNodes.length) box.append(row);
    }
    return [box];
  }

  async function saveItem(item, patch, control) {
    control.disabled = true;
    try {
      await run(client.from('items').update(patch).eq('id', item.id).abortSignal(signal));
      Object.assign(item, patch);
      status.textContent = `${item.name}: 저장했습니다.`;
      render();
    } catch {
      if (!signal.aborted) { status.textContent = '저장하지 못했습니다. 다시 시도해 주세요.'; control.disabled = false; }
    }
  }

  function researchButton(product, item) {
    if (!product) return [];
    const r = research.get(product.id);
    if (r?.status === 'requested') return [];
    const b = button(r?.status === 'done' ? '다시 조사' : '조사 요청', 'button button-ai');
    b.title = 'Claude가 사양, 관리법, 소모품 주기, 보증, 지금 가격을 찾아 출처와 함께 남겨요.';
    b.onclick = () => requestResearch(product, item, b);
    return [b];
  }

  function editButtons(product, card, item = null) {
    if (!product) return [];
    const out = [...researchButton(product, item)];
    const edit = button('고치기');
    edit.onclick = () => { if (!root.querySelector('.items-dialog[open]')) productEditor(product, card, render, item); };
    out.push(edit);
    if (product.enrich_status === 'suggested') {
      const ok = button('제안 맞음');
      ok.onclick = () => confirmProduct(product, ok);
      out.push(ok);
    }
    return out;
  }

  function groupCard(g, ignoredTab) {
    const card = el('article', null, 'items-card');
    const info = el('div', null, 'items-card-info');
    info.append(...cardHead(g.title, g.name));
    const delivered = sortByTime(g.rows.filter(r => r.delivered_at), r => r.delivered_at)[0]?.delivered_at;
    info.append(...facts([...productFacts(g.product),
      ['수량', g.qty > 1 ? `${g.qty}개` : ''],
      ['금액', g.total == null ? '' : (g.totalPartial ? '확인된 것만 ' : '') + money(g.total, g.currency)],
      ['주문한 날', g.orders > 1 && g.firstDay !== g.lastDay ? `${g.firstDay} ~ ${g.lastDay} · ${g.orders}번` : g.lastDay],
      ['받은 날', kstDay(delivered)],
      ['옵션', optionText(g.options)],
    ]));
    info.append(...tagRow(g.product), ...researchBlock(g.product, null), ...sourceBlock(g.rows));
    if (g.basis === 'name_match' && g.orders > 1) info.append(el('p', '이름이 같아서 묶었어요. 다른 물건이면 따로 받으세요.', 'items-note'));
    const tools = el('div', null, 'items-actions items-quiet');
    let decide;
    if (ignoredTab) {
      decide = el('div', null, 'items-decide items-decide-one');
      const undo = button('후보로 되돌리기', 'items-decide-btn');
      undo.onclick = () => setReview(g, 'pending');
      decide.append(undo);
    } else {
      const kind = select(KINDS, defaultKind(g), '종류');
      decide = decideGroup({primary:'have', onPick: value => value === 'ignored' ? setReview(g, 'ignored') : acceptGroup(g, kind.value, null, value === 'have')});
      tools.append(kind);
      const parts = splitCount(g.qty);
      if (parts) {
        const splitAccept = button(`묶음 풀어 소유(${parts}개)`);
        splitAccept.title = `${parts}개를 한 개씩 따로 물건으로 받아요.`;
        splitAccept.onclick = () => acceptGroup(g, kind.value, null, true, true);
        tools.append(splitAccept);
      }
      const existing = itemForProduct(g.key);
      if (existing) {
        const attach = button('기존 물건에 붙이기');
        attach.onclick = () => acceptGroup(g, null, existing.id, true);
        tools.append(attach);
      }
      if (g.count > 1) {
        const split = button('한 줄씩 보기');
        split.onclick = () => card.replaceWith(...g.rows.map(r => groupCard(groupCandidates([{...r, product_key:'row:' + r.id}], () => g.product)[0], false)));
        tools.append(split);
      }
      tools.append(...editButtons(g.product, card));
    }
    card.append(info, decide);
    if (tools.childNodes.length) card.append(tools);
    return card;
  }

  function itemCard(item) {
    const card = el('article', null, 'items-card');
    const info = el('div', null, 'items-card-info');
    const product = products.get(item.product_id);
    const head = cardHead(product?.short_name || item.name, item.name);
    // 이름을 누르면 상세가 열린다.
    const title = button(head[0].textContent, 'items-card-title');
    title.onclick = () => openDetail(item, card);
    head[0].replaceChildren(title);
    info.append(...head);
    info.append(...facts(itemFacts(item, product)));
    const mySources = (links.get(item.id) ?? []).map(id => sourceById.get(id)).filter(Boolean);
    info.append(...tagRow(product, item.tags ?? []), ...researchBlock(product, item), ...sourceBlock(mySources));
    const edit = el('div', null, 'items-actions items-quiet');
    const decide = decideGroup({current: haveOf(item), onPick: async (pick, group) => {
      setBusy(group, true);
      try {
        if (pick === 'ignored') {
          await run(client.rpc('item_ignore', {p_item_id: item.id}).abortSignal(signal));
          items = items.filter(i => i.id !== item.id);
          sources = await readSources();
          render();
          status.textContent = `${item.name}: "인식하지 않음"으로 옮겼습니다.`;
          return;
        }
        const gone = pick === 'gone';
        await run(client.from('items').update({have: !gone}).eq('id', item.id).abortSignal(signal));
        item.have = !gone;
        if (!gone) item.owned_marked_at = new Date().toISOString();
        render();
        status.textContent = `${item.name}: ${gone ? '"소유하지 않음"으로 옮겼습니다. 없는 사유는 고치기에서 적을 수 있어요.' : '"소유"로 옮겼습니다.'}`;
        void askWhen(item, gone ? 'gone' : 'have');
      } catch {
        if (signal.aborted) return;
        status.textContent = '저장하지 못했습니다. 다시 시도해 주세요.';
        setBusy(group, false);
      }
    }});
    // 묶음 풀기: 수량 여러 개나 한 묶음 N개입을 낱개 물건 하나하나로 나눈다.
    const pieces = unpackPieces(item, product);
    const unpack = pieces ? button(`묶음 풀기(${pieces}개)`) : null;
    if (unpack) {
      unpack.title = `낱개 ${pieces}개를 하나씩 따로 물건으로 나눠요. 금액도 나눠서 가져가요.`;
      unpack.onclick = () => unpackItem(item, packCount(item, product), pieces, unpack);
    }
    const detail = button('상세');
    detail.onclick = () => openDetail(item, card);
    edit.append(detail, ...(unpack ? [unpack] : []), ...editButtons(product, card, item));
    card.append(info, decide);
    if (edit.childNodes.length) card.append(edit);
    return card;
  }

  async function unpackItem(item, pack, pieces, control) {
    control.disabled = true;
    try {
      await run(client.from('item_events').insert({item_id: item.id, kind: 'unpack', detail: {pieces, pack: pack || null}}).abortSignal(signal));
      if (pack) {
        await run(client.from('items').update({qty: pieces, unit: '개'}).eq('id', item.id).abortSignal(signal));
        item.qty = pieces; item.unit = '개';
      }
      for (let k = 1; k < pieces; k++) await run(client.rpc('item_split', {p_item_id: item.id, p_count: 1}).abortSignal(signal));
      status.textContent = `${item.name}: 묶음을 풀어 낱개 ${pieces}개로 나눴습니다.`;
      await reloadItems();
      void askWhen(item, 'unpack');
    } catch {
      if (signal.aborted) return;
      status.textContent = '묶음을 다 풀지 못했습니다. 새로고침해서 확인한 뒤 다시 눌러 주세요.';
      control.disabled = false;
    }
  }

  function acceptGroup(g, kind, itemId, have, split = false) {
    const ids = g.ids;
    const label = itemId ? '기존 물건에 붙였습니다' : split ? `묶음을 풀어 ${g.qty}개를 소유로 넣었습니다` : have ? '소유로 넣었습니다' : '소유하지 않음으로 넣었습니다';
    status.textContent = `${g.title}: ${label}.`;
    enqueue(sources.filter(r => ids.includes(r.id)), 'accepted',
      () => client.rpc('item_accept', {p_source_ids: ids, p_item_id: itemId, p_name: null, p_kind: kind, p_split: split, p_have: have}),
      `${g.title}: 저장하지 못해 후보로 되돌렸습니다.`);
  }

  function setReview(g, review) {
    const ids = g.ids;
    status.textContent = review === 'ignored' ? `${g.title}: 인식하지 않음으로 옮겼습니다.` : `${g.title}: 후보로 되돌렸습니다.`;
    enqueue(sources.filter(r => ids.includes(r.id)), review,
      () => client.rpc('item_set_review', {p_source_ids: ids, p_review: review}),
      `${g.title}: 저장하지 못해 되돌렸습니다.`);
  }

  let sourceById = new Map();
  function render() {
    drawFilter();
    sourceById = new Map(sources.map(r => [r.id, r]));
    renderTabs();
    const onItemTab = tab === 'have' || tab === 'consumable' || tab === 'gone';
    let cards;
    if (onItemTab) {
      const q = query.trim().toLowerCase();
      // 출처 고르기: 이 물건에 붙은 구매 줄 중 하나라도 그 출처면 보인다.
      const fromSource = i => source === 'all' || (links.get(i.id) ?? []).some(id => sourceById.get(id)?.source === source);
      const hits = sortByTime(items.filter(i => fromSource(i) && itemMatches(i, products.get(i.product_id), q, category, tab)), i => i.acquired_at, sort);
      cards = hits.slice(0, shown).map(itemCard);
      more.hidden = hits.length <= shown;
      if (!hits.length) cards = [el('p', query ? '찾는 물건이 없습니다.' : tab === 'have' ? '소유한 물건이 없습니다. "후보"에서 소유를 누르면 여기에 모입니다.' : tab === 'consumable' ? '가지고 있는 소비재가 없습니다.' : '소유하지 않은 물건이 없습니다.', 'workspace-empty')];
    } else {
      const groups = sortByTime(groupCandidates(sources.filter(r => r.review === tab), key => productsByKey.get(key)).filter(g => matches(g, query, source, category)), g => g.rows[0]?.ordered_at, sort);
      cards = groups.slice(0, shown).map(g => groupCard(g, tab === 'ignored'));
      more.hidden = groups.length <= shown;
      if (!groups.length) cards = [el('p', tab === 'ignored' ? '인식하지 않음으로 둔 줄이 없습니다.' : '확인할 후보가 없습니다.', 'workspace-empty')];
    }
    list.replaceChildren(...cards);
  }

  addForm.onsubmit = async event => {
    event.preventDefault();
    const name = addName.value.trim();
    if (!name) { addName.focus(); return; }
    addSave.disabled = true;
    try {
      await run(client.rpc('item_add', {p_name: name, p_kind: addKind.value}).abortSignal(signal));
      addName.value = '';
      addForm.hidden = true;
      addOpen.hidden = false;
      tab = 'have';
      // 날짜 없는 물건은 목록 맨 뒤라서, 방금 등록한 이름으로 찾아 보여 준다.
      search.value = name;
      query = name;
      shown = SHOW;
      await reloadItems();
      status.textContent = `${name}: 물건으로 등록했습니다.`;
    } catch {
      if (!signal.aborted) status.textContent = '등록하지 못했습니다. 다시 시도해 주세요.';
    } finally { addSave.disabled = false; }
  };

  let timer;
  search.oninput = () => { clearTimeout(timer); timer = setTimeout(() => { query = search.value; shown = SHOW; render(); }, 200); };
  sortPick.select.onchange = () => { sort = sortPick.select.value; shown = SHOW; render(); };
  drawFilter();
  more.onclick = () => { shown += SHOW; render(); };
  void load();
  return {element: root, dispose() { clearTimeout(timer); controller.abort(); }};
}
