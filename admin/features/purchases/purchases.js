// 구매: 산 상품 한 줄에서 인식, 구분, 소유를 답하고, 직접 본 것에 내 배지를 붙인다. 탭은 검토 대기, 내 구매(배지), 제외.
// 답은 누르는 대로 창구가 기록 DB의 schema input에 적고, 화면은 다시 계산한 결과를 받는다.
import {announcePopup, button, card, chips, controls, el, empty, page, pageHead, searchBox} from '../../design/ui.js';
import {createListPager, revealPageTop} from '../../design/list-pager.js';
import {createNotice} from '../../design/notice.js';
import {nameList} from '../../design/name-list.js';
import {popup} from '../../design/popup.js';
import {postCategories} from '../../shared/taxonomy/categories.js';
import {postTags} from '../../shared/taxonomy/tags.js';
import {badgePanel} from './badge-panel.js';
import {categoryManage} from './category-manage.js';
import {categoryPanels} from './category-panel.js';
import {countRows} from '../../shared/purchase/count-rows.js';
import {productCategories} from '../../shared/purchase/product-categories.js';
import {ORDERS, createApi, reason} from '../../shared/purchase/purchases-api.js';
import {lineParts} from './line-parts.js';
import {orderView} from './order-view.js';
import {productAttributes} from './product-attributes.js';
import {purchaseActions} from './purchase-actions.js';
import {purchaseList} from './purchase-list.js';
import {saveQueue} from './save-queue.js';
import {recordStore} from '../../shared/attributes/records.js';
import {recordsByThing} from '../../shared/attributes/things-model.js';
import {matchesTyped, purchaseTexts} from '../../shared/purchase/product-search.js';
import {productTags} from '../../shared/purchase/product-tags.js';
import {tagsPanel} from './tags-panel.js';
import {thingAliases} from '../../shared/purchase/thing-aliases.js';
import {TABS, changeRows, connect, countByCategory, orderedText, ordersOf, otherProducts, pages, place, sections, thingsOf, wholeOrders} from '../../shared/purchase/purchases-model.js';
import {clock, dayText} from './purchases-text.js';
import {fact, heads, leaveToSave, press} from './view-parts.js';

const PAGE = 20;  // 한 쪽의 줄 수
const NAMES = 60; // 프로덕트 고르기에서 한 번에 보이는 줄. 이름을 적으면 좁혀진다

// only: 목록 없이 이 주문 줄(주문 번호-줄 번호)의 팝업만 연다(타임라인의 직접 입력). 닫히고 저장이 끝나면 onClose
export function mountPurchases({client, label, params, only = null, onClose}) {
  const element = page({className:'buy-page'});
  const notice = createNotice(element);
  const stop = new AbortController();
  const call = createApi(client, stop.signal), callOrders = createApi(client, stop.signal, ORDERS);
  const head = pageHead(label, {onRefresh:() => void load()});
  const box = card(null, {className:'buy-card ui-card-flat'});
  if (!only) element.append(head.element, box);

  const top = el('div', null, 'buy-head'), outSlot = el('span', null, 'buy-out');
  top.append(outSlot, el('span', '인식', 'buy-col'), el('span', '소유', 'buy-col buy-own'), head.actions);
  const tabSlot = el('div', null, 'buy-list-tabs'), body = el('div', null, 'buy-body'), rows = el('div', null, 'buy-rest');
  let at = 0, tab = TABS[0][0], badge = '';
  const pager = createListPager(rows, '구매 페이지', step => { at += step; draw(); revealPageTop(rows, true); });
  body.append(rows, pager.element);
  const search = searchBox('프로덕트'), searchRow = controls(search);
  searchRow.classList.add('buy-search');
  search.addEventListener('input', () => { at = 0; draw(); });
  const records = recordStore(client);
  let notes = new Map();

  let latest = null, data = null, kept = null, orders = [], arrived = '';
  const aliases = thingAliases(client), tags = productTags(client);
  // 카테고리의 이름. 관리 창은 글 관리와 같은 창이고 프로덕트 탭으로 열린다
  const categories = productCategories(client, {used:() => ({counts:countByCategory(data)}), onChange:() => redraw()});
  const manager = nameList({title:'카테고리·태그', notice, lists:[postCategories(client).names, categories.names, postTags(client, {onChange:() => void tags.read().then(redraw, () => {})}).names]});
  element.append(manager.element);

  // ── 카테고리 나무: 목록 자리에 보이고, 뒤로 가면 목록으로 돌아온다 ──
  const treeHead = el('div', null, 'buy-tree-head'), treeBody = el('div', null, 'buy-body');
  let manage = null, treeShown = false;
  const treeView = {get isOpen() { return treeShown && element.isConnected; }, requestClose() { showTree(false); }};
  function showTree(on) {
    if (treeShown === on) return;
    treeShown = on;
    if (on) {
      manage ??= categoryManage({client, categories, call, data:() => data, view:() => shown, open, press, leaveToSave, picker:categoryView.picker, rename:renameCategory, slow, redraw, notice, stop:stop.signal, sheet});
      treeHead.replaceChildren(press('‹ 목록', 'buy-link', 'tree-back', () => showTree(false)), manage.search, head.actions);
      treeBody.replaceChildren(manage.fresh, manage.list);
      box.replaceChildren(treeHead, treeBody);
      redraw();
      void manage.load();
    } else {
      manage.leave();
      top.append(head.actions);
      box.replaceChildren(searchRow, tabSlot, top, body);
      redraw();
    }
    announcePopup(treeView);
  }

  // ── 읽기 ──
  async function load() {
    head.setBusy(true);
    notice.busy('불러오는 중…');
    try {
      await queue.saving;
      const [state, read, noted] = await Promise.all([call('read'), readOrders().catch(error => ({error})), readRecords(), categories.read(), aliases.read(), tags.read(), readBadge(), attributes.read()]);
      kept = null;
      take(state, true);
      notice.clear('busy');
      if (treeShown) void manage.load();
      if (read?.error && !stop.signal.aborted) notice.bad(reason(read.error, '주문 정보를 불러오지 못했어요. 새로고침을 눌러 주세요.'));
      if (noted && !stop.signal.aborted) notice.bad(reason(noted, '물건 기록을 불러오지 못했어요. 새로고침을 눌러 주세요.'));
    } catch (error) {
      if (!stop.signal.aborted) notice.bad(reason(error, '구매를 불러오지 못했어요. 새로고침을 눌러 주세요.'));
    } finally { head.setBusy(false); }
  }
  // 로그인한 계정의 배지 그림
  async function readBadge() {
    const {data:{session}} = await client.auth.getSession();
    const {data:account, error} = await client.from('account').select('badge').eq('login_id', session?.user?.id).maybeSingle();
    if (error) throw error;
    badge = account?.badge ?? '';
  }
  async function readOrders() { ({orders} = await callOrders('read')); }
  // 검색에 쓰는 물건 기록. 물건 보기를 안 받은 계정(42501)은 기록 없이 찾는다. 다른 실패는 돌려준다
  async function readRecords() {
    try { notes = recordsByThing(await records.read()); } catch (error) { if (error.code !== '42501') return error; }
    return null;
  }
  // 받음을 누르거나 되돌리면 주문과 배송의 상태가 바뀌므로 주문도 다시 읽는다
  function take(state, ordersRead = false) {
    if (stop.signal.aborted) return;
    categories.take(state.categories);
    const now = state.lines.filter(line => line.delivered).map(line => line.order_id + '-' + line.line_no).join();
    if (!ordersRead && now !== arrived) readOrders().then(() => { if (!queue.waiting) take(latest, true); }, () => {});
    arrived = now;
    latest = state;
    data = connect({...state, orders}, aliases.list);
    attributes.connect();
    kept = place(data, kept);
    if (!top.isConnected && !treeShown) box.replaceChildren(searchRow, tabSlot, top, body);
    redraw();
  }

  // ── 적기 ──
  const queue = saveQueue({
    call, notice, stop:stop.signal, onSettled:categories.changed,
    onState(state, last) {
      latest = state;
      if (last) take(state); // 뒤에 더 누른 것이 있으면 마지막 결과만 옮긴다
    },
    async reread() { take((await Promise.all([call('read'), aliases.read(), tags.read()]))[0]); },
    onUndone() { if (treeShown) void manage.load(); },
  });

  // ── 카드 ──
  function draw() {
    if (treeShown) { manage.draw(); return; }
    const typed = search.value.trim(), sources = typed && {data, details:attributes.details(), records:notes, tags:tags.list, categoryText:categories.fullText};
    const {shown:groups, counts} = sections(data, kept, tab, typed ? line => matchesTyped(purchaseTexts(line, sources), typed) : null), split = pages(groups, PAGE);
    at = Math.min(at, Math.max(split.length - 1, 0));
    const bar = markedTabs(TABS.map(([value, text]) => [value, `${text} ${counts[value].toLocaleString('ko-KR')}`]), tab, '구매 보기', 'list', value => {
      tab = value;
      at = 0;
      kept = place(data);
      redraw();
    });
    tabSlot.replaceChildren(bar);
    outSlot.replaceChildren(press('기록', 'buy-link', 'log', () => void openLog()), press('카테고리', 'buy-link', 'tree', () => showTree(true)));
    rows.replaceChildren(...list(split[at] ?? []));
    if (!groups.length) rows.append(empty('구매가 없어요.'));
    pager.update(at, at < split.length - 1, split.length);
  }
  function markedTabs(tabs, selected, label, name, onChange) {
    const {element:bar} = chips(tabs.map(([value, text]) => ({value, label:text})), {selected, label, tabs:true, onChange});
    for (const node of bar.children) node.dataset.mark = `${name} ${node.dataset.value}`;
    return bar;
  }
  // 누른 버튼이 다시 그려져도 초점이 남게 한다
  function redraw() {
    const active = element.ownerDocument.activeElement, mark = active?.dataset?.mark;
    const root = sheet.isOpen ? sheet.body : box, inside = mark && root.contains(active);
    draw();
    shown?.rows?.sync();
    if (typing()) { stale = true; shown.fill?.(); return; } // 쓰는 중인 칸을 새로 그리면 한글 조합이 끊긴다. 칸 아래의 목록만 바꾼다
    if (sheet.isOpen) paint();
    if (inside) [...root.querySelectorAll('[data-mark]')].find(node => node.dataset.mark === mark)?.focus({preventScroll:true});
  }

  // ── 팝업 ──
  let shown = null, stale = false;
  const typing = () => sheet.isOpen && sheet.body.contains(element.ownerDocument.activeElement) && element.ownerDocument.activeElement.matches('.buy-alias, .buy-memo, .buy-typing');
  const sheet = popup({className:'buy-sheet', onClose() { shown = null; if (only) void queue.saving.then(() => onClose?.()); }, changed:() => Boolean(shown?.rows?.changed()), onSubmit() { if (shown?.view === 'name') rename(data.lineById.get(shown.line).product, shown.typed); else if (shown?.view === 'newCategory') createCategory(shown.name, shown.parent); }});
  const {setRecognized, setOrder, setBadge, chooseKind, chooseCategory, createCategory, renameCategory, rename, setOwned, setAlias, setTag, receive, setMemo, setCount, slow, split, changeProduct} = purchaseActions({queue, categories, aliases, tags, notice, data:() => data, kept:() => kept, latest:() => latest, shown:() => shown, open, paint, redraw, box, sheet});
  const parts = lineParts({open, chooseKind, receive, setOwned, setOrder, setAlias, setCount}), {kinds, ownSwitch, countedLine, thingEntry} = parts;
  const list = purchaseList({categories, kept:() => kept, badge:() => badge, open, parts, setRecognized, setBadge});
  const wholeOrder = orderView({data:() => data, open, sheet, parts, setRecognized, setMemo, split});
  const attributes = productAttributes({client, categories, notice, data:() => data, shown:() => shown, remember:queue.remember, redraw});
  // 다른 것을 누르느라 칸을 나온 것이면 그 누름이 끝난 뒤에 다시 그린다
  sheet.body.addEventListener('focusout', () => setTimeout(() => { if (stale && sheet.isOpen && !typing()) redraw(); }, 250));
  function open(view) {
    shown = view;
    paint();
    sheet.open(view.view === 'product' ? null : sheet.body.querySelector('input')); // 카테고리 탭은 바로 고를 것이 있어 휴대폰의 글쇠판을 띄우지 않는다
  }
  function paint() {
    const line = shown.line && data.lineById.get(shown.line), view = shown.line && (!line || !line.product && shown.view !== 'order') ? {title:'', nodes:[empty('그사이 기록이 바뀌었어요. 닫고 다시 골라 주세요.')]} : VIEWS[shown.view](line);
    const {scrollTop} = sheet.body;
    stale = false;
    sheet.heading.textContent = view.title;
    sheet.body.replaceChildren(...view.nodes);
    sheet.foot.replaceChildren(...view.foot ?? []);
    sheet.body.scrollTop = scrollTop;
  }
  async function openLog(before = null) {
    if (!before) open({view:'log', changes:null});
    const view = shown;
    try {
      await queue.saving;
      const result = await call('changes', {before});
      categories.take(result.categories);
      Object.assign(view, {changes:[...view.changes ?? [], ...result.changes], more:result.more});
    } catch (error) {
      if (!stop.signal.aborted) notice.bad(reason(error, '바꾼 기록을 불러오지 못했어요.'));
      return;
    }
    if (shown === view) paint();
  }
  function tabBar(tabs, tab) {
    const bar = markedTabs(tabs, tab, '프로덕트 보기', 'tab', value => {
      Object.assign(shown, {tab:value, typed:'', tags:null, found:null, fill:null}); // 태그의 차례는 탭을 열 때 한 번만 정한다
      redraw();
      sheet.body.scrollTop = 0;
    });
    bar.classList.add('buy-tabs');
    return bar;
  }
  // 이름을 누르면 고친다. 직접 쓴 이름에는 표시가 붙고, 없으면 규칙이 만든 이름
  const nameFact = line => {
    const {product} = line, node = el('div', null, 'buy-title-fact'), label = el('span', '프로덕트명');
    const name = press(product.name, 'buy-link', 'rename', () => open({view:'name', line:line.id, typed:product.name}));
    name.setAttribute('aria-label', product.name + ' 이름 바꾸기');
    if (product.name_by === 'input') label.append(el('span', '직접 입력', 'buy-by'));
    node.append(label, name);
    return node;
  };
  const productPanel = line => {
    if (shown.rowsFor !== line.product.id) Object.assign(shown, {rowsFor:line.product.id, rows:attributes.rowsOf(line.product.id)});
    return [
      nameFact(line),
      kinds(line.product, 'pick', line.product.name),
      press('다른 프로덕트로 바꾸기', 'buy-link buy-other', 'other', () => open({view:'other', line:line.id, typed:''})),
      shown.rows.element,
    ];
  };
  const categoryView = categoryPanels({categories, call, data:() => data, shown:() => shown, open, paint, sheet, notice, stop:stop.signal, openNames:() => manager.open('product'), chooseCategory, createCategory, renameCategory});
  const VIEWS = {
    // 답할 것을 표대로 탭에 나눈다. 프로덕트: 이름, 구분, 속성 / 주문: 인식, 받음, 물건 수, 나누기, 메모 / 물건: 별칭, 소유 / 카테고리 / 태그 / 배지
    // 이어진 것이 없으면 그 탭도 없다. 여기서 제외한 주문은 창을 닫을 때까지 제자리에 남아 다시 켤 수 있다
    node() { return manage.panel(); },
    move() { return manage.movePanel(); },
    product(line) {
      shown.orders ??= ordersOf(line.product).map(x => x.id);
      const seen = shown.orders.map(id => data.lineById.get(id)).filter(Boolean), from = seen.includes(line) && line.recognized ? line : seen.find(x => x.recognized) ?? line;
      const {product} = from, linked = [...seen, ...ordersOf(product).filter(x => !seen.includes(x))], things = from.recognized ? thingsOf(product) : [];
      const tabs = [...from.recognized ? [['product', '프로덕트']] : [], ['orders', '주문'], ...things.length ? [['things', '물건']] : [], ...from.recognized ? [['category', '카테고리'], ['tags', '태그'], ['badge', '배지']] : []];
      const tab = tabs.some(([value]) => value === shown.tab) ? shown.tab : tabs[0][0];
      const panels = {
        product:() => productPanel(from),
        category:() => categoryView.panel(product, from),
        tags:() => tagsPanel(product, {tags, data:() => data, shown:() => shown, setTag}),
        badge:() => badgePanel(from, {badge, categories, kinds, setBadge}),
        orders:() => wholeOrders(data, linked).map(lines => wholeOrder(lines, product)),
        things:() => [heads('별칭', '소유'), ...ordersOf(product).flatMap(bought => countedLine(bought, product)), ...product.things.map(thing => thingEntry(thing, product, '직접 등록'))],
      };
      const panel = el('div', null, 'buy-panel');
      panel.append(...panels[tab]());
      return {title:product.name, nodes:[tabBar(tabs, tab), panel]};
    },
    newCategory:line => categoryView.newCategory(line),
    order(line) { return {title:'주문', nodes:[wholeOrder(data.lines.filter(x => x.order_id === line.order_id))]}; },
    name(line) {
      const input = el('input', null, 'control'), {product} = line;
      input.value = shown.typed;
      input.maxLength = 300;
      input.setAttribute('aria-label', '이름');
      input.addEventListener('input', () => { shown.typed = input.value; });
      return {title:'이름 바꾸기', nodes:[input, ...[...new Set(product.lines.filter(x => x.recognized).map(orderedText))].map(name => el('p', name, 'buy-ordered'))],
        foot:[button('취소', {onClick:() => sheet.close()}), button('저장', {primary:true, submit:true})]};
    },
    log() {
      const {changes, more} = shown, nodes = [];
      let date = '';
      for (const row of changeRows(changes ?? [], categories.lineText)) {
        const at = new Date(row.at), on = dayText(at);
        if (on !== date) nodes.push(el('h3', date = on, 'buy-date'));
        const node = el('div', null, 'buy-change'), text = el('p');
        text.append(row.label + ' ', ...row.before ? [el('span', row.before), ' → '] : [], el('b', row.after));
        node.append(el('strong', row.name + (row.count > 1 ? ` 외 ${row.count - 1}개` : '')), el('time', clock.format(at)), text);
        nodes.push(node);
      }
      if (more) nodes.push(press('더 보기', 'buy-link', 'more', () => void openLog(more)));
      return {title:'바꾼 기록', nodes:nodes.length ? nodes : changes ? [empty('바꾼 것이 없어요.')] : []};
    },
    other(line) {
      const input = searchBox('프로덕트'), names = el('div');
      const fill = () => {
        const found = otherProducts(data, line.product, shown.typed);
        names.replaceChildren(...found.slice(0, NAMES).map(p => press(p.name, 'buy-pick', 'to ' + p.id, () => void changeProduct(line, p))), ...found.length ? [] : [empty('찾는 이름이 없어요.')]);
      };
      input.value = shown.typed;
      input.addEventListener('input', () => { shown.typed = input.value; fill(); });
      input.addEventListener('keydown', event => { if (event.key === 'Enter') event.preventDefault(); });
      fill();
      return {title:'다른 프로덕트로 바꾸기', nodes:[input, names]};
    },
    things(line) {
      return {title:orderedText(line), nodes:[
        ...countRows(line, count => setCount(line, count)),
        ...line.things.length > 1 ? line.things.map((thing, i) => fact(`${thing.alias ?? i + 1 + '번'} 소유`, ownSwitch(thing, `${thing.alias ?? i + 1 + '번'} 소유`))) : [],
      ]};
    },
  };

  // 물건 화면의 '주문'에서 왔으면(?order=주문) 그 주문을, 대시보드 검색에서 왔으면(?product=번호) 그 프로덕트를 연다
  const asked = params?.get('order'), wanted = params?.get('product');
  void load().then(() => {
    if (only) {
      const saved = data?.lineById.get(only);
      if (stop.signal.aborted) return;
      if (saved) open({view:saved.product ? 'product' : 'order', line:saved.id});
      else if (data) notice.bad('방금 넣은 것을 찾지 못했어요. 구매 화면에서 열어 주세요.');
      return;
    }
    if (stop.signal.aborted || !data) return;
    const line = asked && data.lines.find(one => one.order_id === asked);
    if (line) { open({view:'order', line:line.id}); return; }
    if (!wanted) return;
    const bought = data.lines.filter(one => one.product?.id === wanted), found = bought.find(one => one.recognized) ?? bought[0];
    if (found) open({view:'product', line:found.id});
    else { search.value = data.productById.get(wanted)?.name ?? ''; draw(); } // 산 기록 없이 등록한 것
  });
  return {element, dispose() { stop.abort(); notice.endUndo(); manager.close(); attributes.close(); sheet.close(); sheet.element.remove(); }};
}
