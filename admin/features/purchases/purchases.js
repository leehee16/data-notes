// 구매: 산 상품 한 줄에서 인식, 구분, 소유를 답하고, 직접 본 것에 내 배지를 붙인다. 탭은 검토 대기, 내 구매(배지), 제외.
// 답은 누르는 대로 창구가 기록 DB의 schema input에 적고, 화면은 다시 계산한 결과를 받는다.
import {announcePopup, button, card, chips, el, empty, field, page, pageHead, searchBox} from '../../design/ui.js';
import {matchesWords, searchWords} from '../../search.js';
import {createListPager, revealPageTop} from '../../design/list-pager.js';
import {createNotice} from '../../design/notice.js';
import {createFiles} from '../../files.js';
import {badgeDrawing, writerName} from '../../design/badges.js';
import {nameList} from '../../design/name-list.js';
import {popup} from '../../design/popup.js';
import {postCategories} from '../editor/categories.js';
import {postTags} from '../editor/tags.js';
import {categoryCrumbs, categoryLevel, categoryLine} from './category-line.js';
import {categoryManage} from './category-manage.js';
import {countRows} from './count-rows.js';
import {isCustom, isMaking} from './category-tree.js';
import {productCategories} from './product-categories.js';
import {attributeStore} from '../things/attributes.js';
import {attributeRows} from '../things/attribute-rows.js';
import {categoryKeys} from '../things/category-keys.js';
import {PRODUCT, connectDetails, firstKeys} from '../things/things-model.js';
import {ORDERS, createApi, reason} from './purchases-api.js';
import {receiveIcon} from './receive-icon.js';
import {productTags} from './product-tags.js';
import {thingAliases} from './thing-aliases.js';
import {DURABLE, KINDS, SAME, TABS, byDay, byText, canSplit, changeRows, connect, countByCategory, extraText, hasParcel, isGoods, kindText, methodText, moneyText, orderLines, orderMoney, orderedText, ordersOf, originText, otherProducts, ownedCount, pages, pickedBy, pieces, place, platformText, sameTag, sections, sellerText, setCategory, setItemCount, setKind, setReceived, stateText, tabOf, tagNumber, tagNumbers, tagOrder, thingsOf, wholeOrders} from './purchases-model.js';

const PAGE = 20;  // 한 쪽의 줄 수
const NAMES = 60; // 프로덕트 고르기에서 한 번에 보이는 줄. 이름을 적으면 좁혀진다
const year = new Intl.DateTimeFormat('en', {timeZone:'Asia/Seoul', year:'numeric'});
const day = new Intl.DateTimeFormat('ko-KR', {timeZone:'Asia/Seoul', month:'long', day:'numeric'});
const fullDay = new Intl.DateTimeFormat('ko-KR', {timeZone:'Asia/Seoul', year:'numeric', month:'long', day:'numeric'});
const dayText = at => (year.format(at) === year.format(new Date()) ? day : fullDay).format(at);
const whenText = line => line.at ? dayText(new Date(line.at)) : '';
const known = words => words.filter(Boolean).join(' · ');
const whenWhere = line => known([whenText(line), platformText(line)]);
const clock = new Intl.DateTimeFormat('ko-KR', {timeZone:'Asia/Seoul', hour:'numeric', minute:'2-digit'});

// only: 목록 없이 이 주문 줄(주문 번호-줄 번호)의 팝업만 연다(타임라인의 직접 입력). 닫히고 저장이 끝나면 onClose
export function mountPurchases({client, label, params, only = null, onClose}) {
  const element = page({className:'buy-page'});
  const notice = createNotice(element);
  const stop = new AbortController();
  const call = createApi(client, stop.signal), callOrders = createApi(client, stop.signal, ORDERS);
  const head = pageHead(label, {onRefresh:() => void load()});
  const box = card(null, {className:'buy-card'});
  if (!only) element.append(head.element, box);

  const top = el('div', null, 'buy-head'), outSlot = el('span', null, 'buy-out');
  top.append(outSlot, el('span', '인식', 'buy-col'), el('span', '소유', 'buy-col buy-own'), head.actions);
  const tabSlot = el('div', null, 'buy-list-tabs'), body = el('div', null, 'buy-body'), rows = el('div', null, 'buy-rest');
  let at = 0, tab = TABS[0][0], badge = '';
  const pager = createListPager(rows, '구매 페이지', step => { at += step; draw(); revealPageTop(rows, true); });
  body.append(rows, pager.element);

  let latest = null, data = null, kept = null, orders = [], arrived = '';
  let written = null, details = null, keyManager = null; // 속성
  const aliases = thingAliases(client), tags = productTags(client), store = attributeStore(client), files = createFiles(client);
  // 카테고리의 이름. 관리 창은 글 관리와 같은 창이고 프로덕트 탭으로 열린다
  const categories = productCategories(client, {used:() => ({counts:countByCategory(data)}), onChange:() => redraw()});
  const manager = nameList({title:'카테고리·태그', notice, lists:[postCategories(client).names, categories.names, postTags(client).names]});
  element.append(manager.element);
  const categoryText = categories.text;

  // ── 카테고리 나무: 목록 자리에 보이고, 뒤로 가면 목록으로 돌아온다 ──
  const treeHead = el('div', null, 'buy-tree-head'), treeBody = el('div', null, 'buy-body');
  let manage = null, treeShown = false;
  const treeView = {get isOpen() { return treeShown && element.isConnected; }, requestClose() { showTree(false); }};
  function showTree(on) {
    if (treeShown === on) return;
    treeShown = on;
    if (on) {
      manage ??= categoryManage({client, categories, call, data:() => data, view:() => shown, open, press, leaveToSave, picker:categoryPicker, rename:renameCategory, slow, redraw, notice, stop:stop.signal});
      treeHead.replaceChildren(press('‹ 목록', 'buy-link', 'tree-back', () => showTree(false)), manage.search, head.actions);
      treeBody.replaceChildren(manage.list);
      box.replaceChildren(treeHead, treeBody);
      redraw();
      void manage.load();
    } else {
      manage.leave();
      top.append(head.actions);
      box.replaceChildren(tabSlot, top, body);
      redraw();
    }
    announcePopup(treeView);
  }

  // ── 읽기 ──
  async function load() {
    head.setBusy(true);
    notice.busy('불러오는 중…');
    try {
      await saving;
      const [state, read] = await Promise.all([call('read'), readOrders().catch(error => ({error})), categories.read(), aliases.read(), tags.read(), readBadge(), store.read().then(rows => { written = rows; })]);
      kept = null;
      take(state, true);
      notice.clear('busy');
      if (treeShown) void manage.load();
      if (read?.error && !stop.signal.aborted) notice.bad(reason(read.error, '주문 정보를 불러오지 못했어요. 새로고침을 눌러 주세요.'));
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
  // 받음을 누르거나 되돌리면 주문과 배송의 상태가 바뀌므로 주문도 다시 읽는다
  function take(state, ordersRead = false) {
    if (stop.signal.aborted) return;
    categories.take(state.categories);
    const now = state.lines.filter(line => line.delivered).map(line => line.order_id + '-' + line.line_no).join();
    if (!ordersRead && now !== arrived) readOrders().then(() => { if (!waiting) take(latest, true); }, () => {});
    arrived = now;
    latest = state;
    data = connect({...state, orders}, aliases.list);
    details = connectDetails(data, written);
    kept = place(data, kept);
    if (!top.isConnected && !treeShown) box.replaceChildren(tabSlot, top, body);
    redraw();
  }

  // ── 적기: 차례대로 하나씩 보내고, 화면에는 먼저 보인다 ──
  let saving = Promise.resolve(), waiting = 0;
  const past = []; // 되돌릴 것. {text, changes: 적은 앞뒤의 줄들(Promise), back: 창구가 아닌 곳에 적은 것을 되돌리기}
  function send(work) {
    waiting++;
    const done = saving.then(work).finally(categories.changed);
    saving = done.then(state => {
      waiting--;
      latest = state;
      if (!waiting) take(state); // 뒤에 더 누른 것이 있으면 마지막 결과만 옮긴다
    }, async error => {
      waiting--;
      if (stop.signal.aborted) return;
      past.length = 0;
      notice.endUndo();
      try { take((await Promise.all([call('read'), aliases.read(), tags.read()]))[0]); } catch { /* 아래 안내가 다시 누르라고 알린다 */ }
      notice.bad(reason(error, '저장하지 못했어요. 다시 눌러 주세요.'));
    });
    return done;
  }
  function record(text, steps) {
    const changes = [];
    const done = send(async () => {
      let state, result;
      for (const step of steps) {
        result = await call(...step(state, result));
        changes.unshift(result.change);
        state = result.state;
      }
      return state;
    }).then(() => changes);
    done.catch(() => {});
    remember({text, changes:done});
    return done;
  }
  function remember(entry) {
    past.push(entry);
    if (past.length > 50) past.shift();
    offerUndo();
  }
  const save = (text, answers) => record(text, [() => ['save', {answers}]]);
  function offerUndo() {
    const last = past.at(-1);
    if (!last) { notice.endUndo(); return; }
    notice.undo(last.text, async () => {
      if (past.at(-1) !== last) return;
      past.pop();
      offerUndo();
      if (last.back) { last.back(); return; }
      let changes;
      try { changes = await last.changes; } catch { return; } // 저장이 안 된 것은 이미 알렸다
      send(async () => {
        let state;
        for (const change of changes) ({state} = await call('undo', {change}));
        return state;
      }).then(() => { if (treeShown) void manage.load(); }, () => {});
    });
  }

  const key = line => ({order_id:line.order_id, line_no:line.line_no});
  // 누른 줄은 탭을 바꿀 때까지 제자리에 있다. 제외하면 배지도 없어진다
  function markRecognized(line, on) {
    if (!kept.stay.has(line.id)) kept.stay.set(line.id, tabOf(line));
    line.recognized = on;
    if (line.confirmed) line.confirmed = false;
    return {...key(line), recognized:on ? null : false};
  }
  function setRecognized(line, on) {
    save(on ? '다시 인식했어요' : '제외했어요', [markRecognized(line, on)]);
    redraw();
  }
  // 주문 통째로. DB에는 상품마다 적고 되돌리기는 한 번이다
  function setOrder(lines, on) {
    save(on ? '주문을 다시 인식했어요' : '주문을 제외했어요', lines.filter(line => line.recognized !== on).map(line => markRecognized(line, on)));
    redraw();
  }
  // 붙이면 창구가 지금 보이는 이름, 카테고리, 구분, 소유도 직접 답한 것으로 적는다
  function setBadge(line, on) {
    line.confirmed = on;
    kept.stay.delete(line.id);
    save(on ? '내 배지를 붙였어요' : '배지를 뗐어요', [{...key(line), recognized:on || null}]);
    redraw();
  }
  function chooseKind(product, kind) {
    if (product.kind === kind) return;
    setKind(product, kind);
    save(`${kindText(kind)}로 정했어요`, [{product:product.id, kind}]);
    redraw();
  }
  function chooseCategory(product, category) {
    const next = [product.input_category, product.base_category].includes(category) ? null : category;
    setCategory(product, next);
    save(next ? `${categoryText(category)}에 넣었어요` : '처음 카테고리로 돌렸어요', [{product:product.id, category:next}]);
    redraw();
  }
  // 카테고리를 만들고 이 프로덕트에 붙인다. 되돌리면 둘 다 없던 일이 된다.
  // 창구가 두 번 답하기까지 십몇 초가 걸려, 누르자마자 만든 것이 골라진 화면을 임시 값으로 먼저 보인다. 안 되면 적던 화면으로 돌아간다
  let making = 0;
  function createCategory(typed, parent) {
    const view = shown, {product} = data.lineById.get(view.line), name = typed.trim();
    if (!name || !parent) return false;
    const temp = 'my-making-' + ++making, chosen = {view:'product', tab:'category', line:view.line};
    categories.hold(temp, name, parent);
    setCategory(product, temp);
    record(`${name}에 넣었어요`, [
      () => ['add_category', {name, parent}],
      (state, made) => { categories.take(made.categories); return ['save', {answers:[{product:product.id, category:made.category}]}]; },
    ]).then(() => { if (shown === chosen) paint(); }, () => { if (shown === chosen) open(view); });
    open(chosen);
    sheet.body.scrollTop = 0;
    redraw();
    return true;
  }
  // 직접 만든 카테고리의 이름(원본 purchase.custom_category). 같은 갈래 바로 아래에 같은 이름이 있으면 고치지 않는다
  function renameCategory(key, value) {
    const name = value.trim(), before = categoryText(key);
    if (!name || name === before) return;
    if (categories.taken(key, name)) { notice.bad('그 아래에 같은 이름의 카테고리가 이미 있어요.'); return; }
    const put = next => send(async () => {
      await categories.renameOwn(key, next);
      return latest;
    }).then(redraw, () => {});
    put(name);
    remember({text:'이름을 바꿨어요', back() { put(before); }});
  }
  // 비우고 저장하면 규칙이 만든 처음 이름으로 돌아간다
  function rename(product, typed) {
    const name = typed.trim() || null;
    sheet.close();
    if (name === product.name) return;
    product.name = name ?? product.name;
    save(name ? '이름을 바꿨어요' : '처음 이름으로 돌렸어요', [{product:product.id, name}]);
    redraw();
  }
  function setOwned({id}, owned) {
    const thing = data.thingById.get(id);
    if (!thing) return;
    Object.assign(thing, {owned, owned_by:'input'});
    save(owned ? '소유를 켰어요' : '소유를 껐어요', [{thing:thing.id, owned}]);
    redraw();
  }
  // 비우면 다시 프로덕트명을 따라간다
  function setAlias({id}, typed) {
    const thing = data.thingById.get(id), alias = typed.trim() || null, before = thing?.alias ?? null;
    if (!thing || alias === before) return;
    const put = value => {
      const shown = data.thingById.get(id);
      if (shown) shown.alias = value;
      send(async () => { await aliases.set(id, value); return latest; }).catch(() => {});
    };
    put(alias);
    remember({text:alias ? '별칭을 저장했어요' : '별칭을 지웠어요', back() { put(before); redraw(); }});
  }
  function setTag({id}, typed, on) {
    const product = data.productById.get(id); // 저장이 끝나면 data가 새것이 된다
    if (!product) return;
    const tag = tags.find(typed), name = tag?.name ?? typed, now = tag ? tagNumbers(data, product, tag) : [];
    if (on === now.length > 0) return;
    const numbers = on ? [tagNumber(data, product)] : now;
    const put = value => {
      tags.put(numbers, name, value);
      send(async () => { await tags.save(numbers, name, value); return latest; }).catch(() => {});
    };
    put(on);
    remember({text:on ? `'${name}' 태그를 붙였어요` : `'${name}' 태그를 뺐어요`, back() { put(!on); redraw(); }});
    redraw();
  }
  // 프로덕트의 속성을 적는 줄들
  const rowsOf = id => {
    const product = () => data.productById.get(id); // 저장이 끝나면 data가 새것이 된다
    return attributeRows({
      table:PRODUCT, id:() => tagNumber(data, product()), store, files, notice, values:() => details.byProduct.get(id) ?? [], details:() => details,
      first:() => product() ? firstKeys(details, product(), categories.above(product().category)) : [], reload:readDetails, onSaved() {}, manage:() => manageKeys(product()),
      remember(text, back) { remember({text, back}); },
    });
  };
  async function readDetails() {
    written = await store.read();
    details = connectDetails(data, written);
  }
  function manageKeys({category}) {
    keyManager = categoryKeys(client, {
      notice, line:categories.above(category), nameOf:categoryText, details:() => details,
      async reload() { await readDetails(); shown?.rows?.sync(); redraw(); },
      onClosed() { keyManager = null; },
    });
  }
  // 한 상자에 담긴 다른 상품은 창구의 답이 와야 같이 바뀐다
  function receive(line, on) {
    setReceived(line, on);
    save(on ? '받았어요' : '오는 중으로 돌렸어요', [{...key(line), received:on || null}]);
    redraw();
  }
  function setMemo({id}, typed) {
    const line = data.lineById.get(id), memo = typed.trim() || null; // 저장이 끝나면 data가 새것이 된다
    if (!line || memo === (line.memo ?? null)) return;
    line.memo = memo;
    save(memo ? '메모를 저장했어요' : '메모를 지웠어요', [{...key(line), memo}]);
    redraw();
  }
  function setCount(line, count) {
    setItemCount(data, line, count);
    save(`물건 ${pieces(line).toLocaleString('ko-KR')}개로 고쳤어요`, [{...key(line), item_count:count}]);
    redraw();
  }
  // 다시 계산해야 보이는 것. 끝날 때까지 다른 것을 누르지 못하게 한다
  async function slow(text, steps) {
    notice.busy('저장 중…');
    box.inert = sheet.body.inert = true;
    sheet.setBusy(true);
    try { await record(text, steps); await saving; } catch { await saving; } // 실패는 send가 알렸다
    box.inert = sheet.body.inert = false;
    sheet.setBusy(false);
    notice.clear('busy');
    sheet.close();
  }
  const splitStep = line => () => ['split', key(line)];
  const split = line => slow('나눴어요', [splitStep(line)]);
  function changeProduct(line, to) {
    const own = state => (state?.lines.find(x => x.order_id === line.order_id && x.line_no === line.line_no)?.product) ?? line.product.id;
    return slow('프로덕트를 바꿨어요', [...canSplit(line) ? [splitStep(line)] : [], state => ['same', {a:own(state), b:to.id, answer:SAME}]]);
  }

  // ── 조각 ──
  // mark: 다시 그린 뒤 초점을 되찾을 이름
  function press(text, className, mark, onClick) {
    const node = el('button', text, className);
    node.type = 'button';
    node.dataset.mark = mark;
    node.addEventListener('click', onClick);
    return node;
  }
  function toggle(on, name, mark, onChange) {
    const node = press(null, 'buy-switch', mark, () => onChange(!on));
    node.setAttribute('role', 'switch');
    node.setAttribute('aria-checked', String(on));
    node.setAttribute('aria-label', name);
    return node;
  }
  function kinds(product, mark, name) {
    const node = el('div', null, 'buy-kinds');
    node.setAttribute('role', 'group');
    node.setAttribute('aria-label', name + ' 구분');
    node.append(...KINDS.map(([kind, text]) => {
      const one = press(text, 'button buy-kind', `${mark} ${kind}`, () => chooseKind(product, kind));
      one.setAttribute('aria-pressed', String(product.kind === kind));
      return one;
    }));
    return node;
  }
  // 이름 아래 맨 앞에 있고, 누르면 그 자리에서 모양만 바뀐다
  function parcel(line, name) {
    const received = Boolean(line.received), node = press(null, 'buy-parcel', 'parcel ' + line.id, () => receive(line, !received));
    node.append(receiveIcon(received));
    node.setAttribute('aria-label', name + ' 받음');
    node.setAttribute('aria-pressed', String(received));
    return node;
  }
  function categoryLink(product, mark, line, otherwise) {
    const node = press(product.category ? null : otherwise, 'buy-link', mark, () => open({view:'product', tab:'category', line:line.id}));
    const name = pickedBy(product);
    if (product.category) node.append(categoryLine(categories.trail(product.category).slice(-1))); // 목록에는 맨 아래 이름만. 전체 갈래는 창에
    if (name) node.append(el('span', name, 'buy-by'));
    return node;
  }
  // 택배 상자 옆(상자가 없으면 이름 아래 맨 앞)에 있고, 누르면 창을 열지 않고 내 배지를 붙인다. 검토 대기의 줄에만 있다
  function mine(line, name) {
    const node = press(null, 'buy-mine', 'mine ' + line.id, () => setBadge(line, true));
    node.append(writerName(badgeDrawing(badge) ? '' : '배지', badge));
    node.setAttribute('aria-label', name + ' 내 배지 붙이기');
    return node;
  }
  const mineOf = line => line.product.kind && line.confirmed === false ? [mine(line, line.product.name)] : []; // 구분을 고르기 전에는 붙일 수 없다
  // 주문에서 답할 것 가운데 글자 줄에 놓는 것: 받음, 물건 수
  const parcelOf = (line, name) => hasParcel(line) ? [parcel(line, name)] : [];
  const countOf = line => line.product.kind === DURABLE ? [press(`물건 ${pieces(line).toLocaleString('ko-KR')}개`, 'buy-link', 'count ' + line.id, () => open({view:'things', line:line.id}))] : [];
  function row(line) {
    const node = el('div', null, 'buy-row'), ordered = orderedText(line), {product} = line;
    const main = el('div', null, 'buy-main'), shownName = line.recognized && product ? product.name : ordered;
    node.append(main, toggle(line.recognized, shownName + ' 인식', 'rec ' + line.id, on => setRecognized(line, on)));
    if (!line.recognized) node.dataset.off = '';
    if (!line.recognized || !product) { main.append(press(ordered, 'buy-link buy-name', 'order-of ' + line.id, () => open({view:'order', line:line.id}))); return node; }
    const links = el('div', null, 'buy-links'), todo = kept.asked.has(line.id);
    const name = press(null, 'buy-link buy-name', 'product ' + line.id, () => open({view:'product', line:line.id}));
    name.append(line.confirmed ? writerName(product.name, badge) : product.name);
    if (line.confirmed) name.setAttribute('aria-label', product.name + ' 내 배지');
    main.append(name);
    const small = known([sellerText(line), extraText(line)]);
    if (small) main.append(el('span', small, 'buy-ordered'));
    links.append(categoryLink(product, 'category ' + line.id, line, '카테고리'));
    if (!todo) links.append(press(kindText(product.kind), 'buy-link', 'kind ' + line.id, () => open({view:'product', line:line.id})));
    links.append(...countOf(line));
    links.prepend(...parcelOf(line, product.name), ...mineOf(line));
    if (links.childElementCount) node.append(links);
    if (product.kind && isGoods(product) && line.things.length === 1) node.append(ownSwitch(line.things[0], product.name + ' 소유'));
    else if (product.kind && isGoods(product) && line.things.length) {
      const some = press(`${ownedCount(line)}/${line.things.length}`, 'buy-link buy-some', 'some ' + line.id, () => open({view:'things', line:line.id}));
      some.setAttribute('aria-label', `${product.name} 소유 ${line.things.length}개 중 ${ownedCount(line)}개`);
      node.append(some);
    }
    if (todo) node.append(kinds(product, 'pick ' + line.id, product.name));
    return node;
  }
  function ownSwitch(thing, name) {
    const node = toggle(Boolean(thing.owned), name, 'own ' + thing.id, on => setOwned(thing, on));
    node.classList.add('buy-own');
    return node;
  }
  // 주문 탭에 있다. 둘 이상이면 주문 통째로 인식을 켜고 끈다
  const orderSwitch = lines => lines.length > 1 ? [toggle(lines.some(x => x.recognized), whenWhere(lines[0]) + ' 주문 인식', 'order ' + lines[0].order_id, value => setOrder(lines, value))] : [];
  // 목록에는 산 날 아래에 상품만 있다. 산 곳, 금액, 결제는 상품을 누르면 뜨는 창의 주문 탭에
  const list = groups => byDay(groups).flatMap(({orders}) => [el('h3', whenText(orders[0][0]) || '날짜 미상', 'buy-day'), ...orders.flat().map(row)]);

  // ── 카드 ──
  function draw() {
    if (treeShown) { manage.draw(); return; }
    const {shown:groups, counts} = sections(data, kept, tab), split = pages(groups, PAGE);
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
  const sheet = popup({className:'buy-sheet', onClose() { shown = null; if (only) void saving.then(() => onClose?.()); }, changed:() => Boolean(shown?.rows?.changed()), onSubmit() { if (shown?.view === 'name') rename(data.lineById.get(shown.line).product, shown.typed); else if (shown?.view === 'newCategory') createCategory(shown.name, shown.parent); }});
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
      await saving;
      const result = await call('changes', {before});
      categories.take(result.categories);
      Object.assign(view, {changes:[...view.changes ?? [], ...result.changes], more:result.more});
    } catch (error) {
      if (!stop.signal.aborted) notice.bad(reason(error, '바꾼 기록을 불러오지 못했어요.'));
      return;
    }
    if (shown === view) paint();
  }
  const fact = (name, value) => { const node = el('div', null, 'buy-fact'); node.append(el('span', name), value); return node; };
  // 이름과 작은 글, 오른쪽 글자 링크
  function entry(name, small, link) {
    const node = el('div', null, 'buy-entry'), words = el('div');
    words.append(el('span', name), ...small ? [el('small', small)] : []);
    node.append(words, ...link ? [link] : []);
    return node;
  }
  // 주문 하나를 기록 그대로: 산 날, 산 곳, 상태, 주문번호, 기록이 온 곳 → 상품마다 답할 것 → 금액 → 결제 → 배송. here: 지금 보고 있는 프로덕트
  function wholeOrder(lines, here = null) {
    const node = el('section', null, 'buy-whole'), head = el('div', null, 'buy-whole-head'), words = el('div'), [line] = lines, {order} = line, sold = orderLines(data, lines);
    words.append(el('h3', whenWhere(line)));
    if (order) words.append(el('small', known([stateText(order), clock.format(new Date(order.at)) + ' 주문'])), el('small', '주문번호 ' + order.order_no), el('small', '출처 ' + (originText(order) || '정보 없음')));
    head.append(words, ...orderSwitch(lines));
    node.append(head, heads('상품', '인식'), ...sold.map(one => soldEntry(one, order, here)));
    if (!order) return node;
    node.append(
      facts('금액', orderMoney(order).map(([name, value]) => fact(name, el('b', value)))),
      facts('결제', order.payments.length ? order.payments.map(payment => entry(methodText(payment), paidText(payment), el('b', moneyText(payment.amount, payment.currency)))) : [el('p', '결제 정보 없음', 'buy-ordered')]),
      ...order.shipments.length ? [facts('배송', order.shipments.map(box => entry(known([box.carrier ?? '택배']) + (box.invoice_no ? ' ' + box.invoice_no : ''), sentText(box, sold, order.shipments.length > 1), el('b', stateText(box)))))] : []);
    return node;
  }
  const facts = (name, nodes) => { const node = el('div', null, 'buy-facts'); node.append(...name ? [el('h4', name)] : [], ...nodes); return node; };
  const momentText = at => at ? `${dayText(new Date(at))} ${clock.format(new Date(at))}` : '';
  const paidText = payment => known([momentText(payment.at), ...new Set([payment.store, payment.payee]), payment.ref_no && '승인번호 ' + payment.ref_no, payment.orders > 1 && `주문 ${payment.orders}건 함께 결제`,
    payment.status !== '승인' && [payment.status, moneyText(payment.canceled_amount, payment.currency), momentText(payment.canceled_at)].filter(Boolean).join(' ')]);
  // 상자가 여럿이면 무엇이 들었는지도
  const sentText = (box, sold, many) => known([box.shipped_at && '발송 ' + momentText(box.shipped_at), box.delivered_at && '도착 ' + momentText(box.delivered_at), many && sold.filter(one => one.shipment === box.id).map(orderedText).join(' / ')]);
  // 상품 한 줄. 다른 프로덕트의 이름을 누르면 그 프로덕트로 간다. 취소·반품한 줄에는 스위치가 없다
  function soldEntry(one, order, here) {
    const {line} = one, name = orderedText(one), node = el('div', null, 'buy-entry'), words = el('div');
    const small = known([one.seller, one.quantity > 1 && one.quantity.toLocaleString('ko-KR') + '개', moneyText(one.amount, order?.currency), one.status && stateText(one) !== stateText(order) && stateText(one)]);
    const linked = line?.recognized && line.product && line.product !== here;
    words.append(linked ? press(name, 'buy-link buy-sold', 'go ' + line.id, () => { open({view:'product', line:line.id}); sheet.body.scrollTop = 0; }) : el('span', name), ...small ? [el('small', small)] : []);
    node.append(words);
    if (!line) { node.dataset.off = ''; return node; }
    const memo = line.memo === undefined ? [] : [memoField(line, name)]; // 창구가 아직 메모를 모르면 오지 않는다
    node.append(toggle(line.recognized, `${name} ${whenWhere(line)} 인식`, 'rec ' + line.id, on => setRecognized(line, on)));
    if (!line.recognized || !line.product) { node.dataset.off = ''; words.append(...memo); return node; }
    const links = el('div', null, 'buy-links');
    links.append(...parcelOf(line, name), ...countOf(line), ...canSplit(line) ? [press('나누기', 'buy-link', 'split ' + line.id, () => void split(line))] : []);
    if (links.childElementCount) words.append(links);
    words.append(...memo);
    return node;
  }
  // 산 상품에 적는 메모. 인식과 상관없이 적는다
  function memoField(line, name) {
    const input = el('input', null, 'control buy-memo');
    input.value = line.memo ?? '';
    input.placeholder = '메모';
    input.maxLength = 300;
    input.dataset.mark = 'memo ' + line.id;
    input.setAttribute('aria-label', name + ' 메모');
    return leaveToSave(input, () => setMemo(line, input.value));
  }
  // 칸을 나오거나 Enter를 누르면 저장한다
  function leaveToSave(input, onSave) {
    input.addEventListener('change', () => { input.value = input.value.trim(); onSave(); });
    input.addEventListener('keydown', event => { if (event.key === 'Enter' && !event.isComposing) { event.preventDefault(); input.blur(); } });
    return input;
  }
  // 물건 탭의 산 상품 한 줄: 산 때와 옵션, 물건 수, 그 줄의 물건들
  function countedLine(line, product) {
    const when = known([extraText(line), whenWhere(line)]), many = line.things.length > 1;
    return [el('h4', when, 'buy-count-head'), ...countRows(line, count => setCount(line, count)),
      ...line.things.map((thing, i) => thingEntry(thing, product, many ? i + 1 + '번' : '', known([when, many && i + 1 + '번'])))];
  }
  // 물건 하나: 별칭 칸(비어 있으면 프로덕트명이 흐리게 보인다), 소유. label: 읽어 주는 이름에 붙는 말
  function thingEntry(thing, product, small, label = small) {
    const node = el('div', null, 'buy-entry'), words = el('div'), input = el('input', null, 'control buy-alias');
    input.value = thing.alias ?? '';
    input.placeholder = product.name;
    input.maxLength = 100;
    input.dataset.mark = 'alias ' + thing.id;
    input.setAttribute('aria-label', `${label} 별칭`);
    leaveToSave(input, () => setAlias(thing, input.value));
    words.append(input, ...small ? [el('small', small)] : []);
    node.append(words, ownSwitch(thing, `${product.name} ${label} 소유`));
    return node;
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
  function tagsPanel(product) {
    const input = searchBox('태그'), names = el('div', null, 'buy-tags');
    shown.tags ??= tagOrder(data, product, tags.list);
    const isOn = name => { const tag = tags.find(name); return Boolean(tag) && tagNumbers(data, data.productById.get(product.id), tag).length > 0; };
    const add = () => {
      const name = shown.typed.trim();
      if (!name) return;
      if (!shown.tags.some(one => sameTag(one, name))) shown.tags.unshift(name);
      input.value = shown.typed = '';
      setTag(product, name, true);
      fill(); // 이미 붙어 있으면 바뀐 것이 없어 다시 그리지 않는다
    };
    const fill = () => {
      const typed = shown.typed.trim(), found = searchWords(typed);
      names.replaceChildren(
        ...typed && !shown.tags.some(one => sameTag(one, typed)) ? [press(`‘${typed}’ 추가`, 'ui-option', 'tag-add', add)] : [],
        ...shown.tags.filter(name => matchesWords([name], found)).map(name => {
          const one = press(name, 'ui-option', 'tag ' + name, () => setTag(product, name, !isOn(name)));
          one.setAttribute('aria-pressed', String(isOn(name)));
          return one;
        }));
    };
    input.classList.add('buy-typing');
    input.placeholder = '태그 검색 또는 추가';
    input.setAttribute('aria-label', input.placeholder);
    input.maxLength = 40;
    input.value = shown.typed ??= '';
    input.dataset.mark = 'tag-name';
    input.addEventListener('input', () => { shown.typed = input.value; fill(); });
    input.addEventListener('keydown', event => { if (event.key === 'Enter' && !event.isComposing) { event.preventDefault(); add(); } });
    shown.fill = fill;
    fill();
    return [input, names];
  }
  // 카테고리 고르기: 지금 것, 검색, 고를 것. now(): 지금 것. near(): 치지 않을 때 고를 것. use(key): 찾은 것 가운데 쓸 것. shows: 맨 위에 지금 것을 보일지. steps: 줄의 위 층도 누를 때 {chain(key): 줄에 적을 갈래, press(층)}. mark(key): 이름 옆 표시. count(key): 오른쪽에 보일 수. fixed(): 지금 것을 눌러도 바뀔 것이 없는지. leaf: 마지막 층만 찾기
  function categoryPicker({now, near, pick, use = () => true, mark = () => [], count = () => 0, fixed = () => true, leaf = false, shows = true, steps = null}) {
    const input = searchBox('카테고리'), top = el('div', null, 'buy-category-now'), list = el('div');
    const choose = key => {
      clearTimeout(shown.wait);
      input.value = shown.typed = '';
      shown.found = null;
      pick(key);
    };
    const row = key => {
      const many = count(key), small = many ? [el('small', many.toLocaleString('ko-KR'))] : [];
      if (steps) {
        // 위 층은 그 층을 누르고, 맨 아래 이름과 나머지 자리는 그 카테고리를 고른다
        const node = el('div', null, 'buy-category'), chain = steps.chain(key);
        const line = categoryCrumbs(chain, categoryText, one => one === key ? press(null, 'buy-pick', 'category ' + key) : press(null, 'buy-crumb', `layer ${one} ${key}`, () => steps.press(one)));
        line.append(...mark(key));
        node.append(line, ...small);
        node.addEventListener('click', event => { if (!event.target.closest('.buy-crumb')) choose(key); });
        return node;
      }
      const one = press(null, 'buy-category', 'category ' + key, () => choose(key));
      const name = categoryLine(categories.trail(key)), on = now() === key;
      name.append(...mark(key));
      one.append(name, ...small);
      one.setAttribute('aria-pressed', String(on));
      one.disabled = on && fixed();
      return one;
    };
    const fill = () => {
      const typed = shown.typed.trim(), key = now();
      top.replaceChildren(...key && shows ? [row(key)] : []);
      if (typed && !shown.found) return; // 찾는 동안은 있던 목록을 둔다
      const keys = [...new Set(typed ? shown.found.filter(use) : near())];
      list.replaceChildren(...keys.filter(one => one && one !== key).map(row), ...typed && !keys.length ? [empty('카테고리가 없어요.')] : []);
    };
    const find = () => {
      const view = shown, name = input.value.trim();
      view.typed = input.value;
      clearTimeout(view.wait);
      if (!name) { view.found = null; fill(); return; }
      view.wait = setTimeout(async () => {
        try {
          const found = await categories.find(call, name, leaf);
          if (shown !== view || view.typed.trim() !== name) return;
          view.found = found;
          view.fill?.();
        } catch (error) { if (shown === view && !stop.signal.aborted) notice.bad(reason(error, '카테고리를 찾지 못했어요. 다시 검색해 주세요.')); }
      }, categories.ready() ? 0 : 200);
    };
    categories.warm();
    input.classList.add('buy-typing');
    input.maxLength = 40;
    input.value = shown.typed ??= '';
    input.dataset.mark = 'category-name';
    input.addEventListener('input', find);
    input.addEventListener('keydown', event => { if (event.key === 'Enter') event.preventDefault(); });
    shown.fill = fill;
    fill();
    return [top, input, list];
  }
  // 지금 카테고리의 갈래. 층을 누르면 그 아래에 칸이 열린다: 만들기(마지막 층이면 같은 층에. 5층 전이면 아래에도), 직접 만든 것은 이름도. 만들면 이 프로덕트를 거기에 넣는다
  // 지금 카테고리와 다른 갈래의 층을 누르면(검색해서 나온 줄) 그 층의 갈래를 대신 보인다. 다시 누르면 지금 카테고리로 돌아온다
  function categoryNow(product, counts) {
    const current = product.category ? categories.above(product.category) : [], at = shown.step ?? null;
    const key = at && !current.includes(at) ? at : product.category, chain = categories.above(key).reverse(), count = counts.get(key);
    if (!key) return [];
    const beside = one => categories.isLeaf(one) ? categories.above(one)[1] : null; // 같은 층에 만들 때의 위 갈래. 맨 위층의 마지막 층은 없다
    const box = el('div', null, 'buy-category-at'), where = el('div', null, 'buy-node-where');
    const crumbs = categoryCrumbs(chain, categoryText, one => {
      if (!beside(one) && !categories.canHold(one) && !isCustom(one) || isMaking(one)) return null;
      const step = press(null, 'buy-crumb', 'step ' + one, () => { Object.assign(shown, {step:at === one ? null : one, stepName:'', belowName:'', seen:null}); paint(); });
      step.setAttribute('aria-pressed', String(at === one));
      return step;
    });
    where.append(crumbs, categoryLevel(chain.length, categories.isLeaf(key)),
      ...product.base_by && product.base_category === key ? [el('span', byText(product.base_by), 'buy-by')] : []);
    box.append(where, ...count ? [el('small', count.toLocaleString('ko-KR'))] : []);
    if (!at) return [box];
    const nodes = [box];
    if (isCustom(at)) {
      const input = el('input', null, 'control buy-typing');
      input.maxLength = 40;
      input.value = categoryText(at);
      input.dataset.mark = 'step-rename';
      nodes.push(field('이름', leaveToSave(input, () => renameCategory(at, input.value))));
    }
    if (beside(at)) nodes.push(...maker('같은 층에 만들기', beside(at), 'step-new', 'stepName'));
    if (categories.canHold(at)) nodes.push(...maker('아래에 만들기', at, 'step-below', 'belowName'));
    return nodes;
  }
  // 새 이름 칸과 만들기. 친 글은 shown[kept]에 남는다
  function maker(head, parent, mark, kept) {
    const input = el('input', null, 'control buy-typing'), line = el('div', null, 'buy-category-make');
    const add = button('만들기', {primary:true, onClick:() => { if (createCategory(input.value, parent)) add.disabled = true; }});
    input.maxLength = 40;
    input.value = shown[kept] ?? '';
    input.placeholder = '새 카테고리 이름';
    input.dataset.mark = mark;
    input.setAttribute('aria-label', head === '같은 층에 만들기' ? '같은 층의 새 카테고리 이름' : '아래의 새 카테고리 이름');
    input.addEventListener('input', () => { shown[kept] = input.value; add.disabled = !input.value.trim(); });
    input.addEventListener('keydown', event => { if (event.key === 'Enter') event.preventDefault(); });
    add.disabled = !input.value.trim();
    line.append(input, add);
    return [el('h3', head, 'buy-category-head'), line];
  }
  // 치지 않으면 같은 갈래의 것(층을 누르면 그 아래에서 프로덕트가 담긴 것과 직접 만든 것)이고, 직접 고른 뒤에는 바탕의 것이 맨 앞에 남아 누르면 돌아간다. 바탕의 것이 없으면 '처음 카테고리로'
  function categoryPanel({id}, line) {
    const product = () => data.productById.get(id) ?? {}, links = el('div', null, 'buy-category-links');
    links.append(press('새 카테고리', 'buy-link buy-other', 'new-category', () => {
      const [key, above] = categories.above(product().category); // 처음에는 지금 카테고리의 옆자리
      open({view:'newCategory', line:line.id, name:shown.typed.trim(), typed:'', parent:above ?? key ?? null});
    }), press('관리', 'buy-link buy-other', 'manage', () => manager.open('product')));
    const {input_category:picked, base_category:first, category} = product();
    if (picked && !(first && categories.isLeaf(first))) links.append(press('처음 카테고리로', 'buy-link buy-other', 'first-category', () => chooseCategory(product(), category)));
    const counts = countByCategory(data);
    // 누른 층의 아래. 마지막 층을 누르면 그 위 갈래의 아래(같은 층과 그 옆 갈래)
    const layer = () => {
      const at = shown.step;
      return at ? (categories.isLeaf(at) ? categories.above(at)[1] : at) : null;
    };
    const nearby = () => {
      const under = layer(), {base_category:first, category:now} = product();
      // 카테고리가 없으면 옆자리도 없다. 맨 위 갈래를 대신 내면 그중 마지막 층 하나(기프트 카드)만 늘 뜬다
      if (!under) return [first, ...now ? categories.near(now) : []];
      // 검색해서 나온 줄의 층을 눌렀으면 그때 보이던 것(shown.seen)도 남긴다
      const found = [...new Set([...categories.below(under).filter(key => counts.get(key) || isCustom(key)), ...(shown.seen ?? []).filter(key => categories.above(key).includes(under))])].filter(key => key !== now);
      return [...first && categories.above(first).includes(under) ? [first] : [], ...found.sort((a, b) => categories.lineText(a).localeCompare(categories.lineText(b), 'ko'))];
    };
    return [...categoryNow(product(), counts), ...categoryPicker({
      count:key => counts.get(key) ?? 0,
      now:() => product().category, near:() => nearby().filter(categories.isLeaf), use:categories.isLeaf, leaf:true, shows:false,
      mark:key => product().base_by && product().base_category === key ? [el('span', byText(product().base_by), 'buy-by')] : [],
      steps:{
        // 누른 층 아래의 줄은 그 층 밑의 갈래만 적는다
        chain:key => {
          const under = shown.typed.trim() ? null : layer(), chain = categories.above(key).reverse();
          return under && chain.includes(under) ? chain.slice(categories.above(under).length) : chain;
        },
        press(one) {
          clearTimeout(shown.wait);
          Object.assign(shown, {step:one, stepName:'', belowName:'', seen:shown.typed.trim() ? shown.found : shown.seen, typed:'', found:null});
          paint();
          sheet.body.scrollTop = 0; // 누른 층의 갈래와 만들 칸이 위에 있다
        },
      },
      pick:key => { Object.assign(shown, {step:null, seen:null}); chooseCategory(product(), key); },
    }), links];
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
  // 목록 위의 칸 이름: 왼쪽은 그 탭의 이름이 무엇인지, 오른쪽은 스위치
  const heads = (name, answer) => { const node = el('div', null, 'buy-heads'); node.append(el('span', name), el('span', answer)); return node; };
  const productPanel = line => {
    if (shown.rowsFor !== line.product.id) Object.assign(shown, {rowsFor:line.product.id, rows:rowsOf(line.product.id)});
    return [
      nameFact(line),
      kinds(line.product, 'pick', line.product.name),
      press('다른 프로덕트로 바꾸기', 'buy-link buy-other', 'other', () => open({view:'other', line:line.id, typed:''})),
      shown.rows.element,
    ];
  };
  // 산 것 한 줄의 지금 값을 보고 배지를 붙인다. 구분을 모르면 여기서 고른다
  function badgePanel(line) {
    const {product, things} = line, goods = isGoods(product), owned = ownedCount(line);
    const own = !product.kind || !goods || !things.length || things.every(thing => thing.owned === null) ? '' : things.length > 1 ? `${owned}/${things.length}` : owned ? '소유' : '무소유';
    const values = [['산 때', whenWhere(line)], ['이름', product.name], ['카테고리', product.category && categoryLine(categories.trail(product.category))], ['구분', product.kind && kindText(product.kind)], ['소유', own]];
    const attach = press(null, 'button buy-attach', 'badge', () => setBadge(line, !line.confirmed));
    attach.append(writerName(line.confirmed ? '배지 떼기' : '내 배지 붙이기', badge));
    attach.disabled = !product.kind || line.confirmed === undefined; // 창구가 아직 배지를 모르면 confirmed가 오지 않는다
    return [facts(null, values.filter(([, value]) => value).map(([name, value]) => fact(name, typeof value === 'string' ? el('b', value) : value))), ...product.kind ? [] : [kinds(product, 'badge-kind', product.name)], attach];
  }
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
        category:() => categoryPanel(product, from),
        tags:() => tagsPanel(product),
        badge:() => badgePanel(from),
        orders:() => wholeOrders(data, linked).map(lines => wholeOrder(lines, product)),
        things:() => [heads('별칭', '소유'), ...ordersOf(product).flatMap(bought => countedLine(bought, product)), ...product.things.map(thing => thingEntry(thing, product, '직접 등록'))],
      };
      const panel = el('div', null, 'buy-panel');
      panel.append(...panels[tab]());
      return {title:product.name, nodes:[tabBar(tabs, tab), panel]};
    },
    // 이름과 상위 카테고리. 상위는 표준 분류에서만 고른다
    newCategory(line) {
      const input = el('input', null, 'control buy-typing'), parents = key => !isCustom(key) || categories.canHold(key), above = categories.above(line.product.category).filter(parents), heading = el('h3', '상위 카테고리', 'buy-category-head');
      input.value = shown.name;
      input.maxLength = 40;
      input.addEventListener('input', () => { shown.name = input.value; });
      const picker = categoryPicker({now:() => shown.parent, near:() => above.length ? above : categories.near(null), use:parents, pick:key => { shown.parent = key; shown.fill(); }});
      return {title:'새 카테고리', nodes:[field('이름', input), heading, ...picker],
        foot:[button('취소', {onClick:() => open({view:'product', tab:'category', line:line.id})}), button('저장', {primary:true, submit:true})]};
    },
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

  // 물건 화면의 '주문'에서 왔으면(?order=주문) 그 주문을 연다
  const asked = params?.get('order');
  void load().then(() => {
    if (only) {
      const saved = data?.lineById.get(only);
      if (stop.signal.aborted) return;
      if (saved) open({view:saved.product ? 'product' : 'order', line:saved.id});
      else if (data) notice.bad('방금 넣은 것을 찾지 못했어요. 구매 화면에서 열어 주세요.');
      return;
    }
    const line = asked && data?.lines.find(one => one.order_id === asked);
    if (line && !stop.signal.aborted) open({view:'order', line:line.id});
  });
  return {element, dispose() { stop.abort(); notice.endUndo(); manager.close(); keyManager?.close(); sheet.close(); sheet.element.remove(); }};
}
