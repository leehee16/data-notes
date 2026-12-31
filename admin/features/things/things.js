// 물건: 가진 물건의 목록에서 소유를 켜고 끄고, 하나를 열면 그 물건의 별칭·속성·기록과 프로덕트, 주문을 본다.
// 산 기록과 소유는 구매 화면과 같은 창구(purchases-api.js)로 읽고 적는다. 속성은 hojin-apps의 purchase(attributes.js), 기록은 life(records.js)에 적는다.
import {button, chips, controls, card, el, empty, field, icon, page, pageHead, searchBox} from '../../design/ui.js';
import {createListPager, revealPageTop} from '../../design/list-pager.js';
import {createNotice} from '../../design/notice.js';
import {popup} from '../../design/popup.js';
import {clip, createFiles, heldChips} from '../../files.js';
import {categoryLine} from '../../shared/purchase/category-line.js';
import {countRows} from '../../shared/purchase/count-rows.js';
import {productCategories} from '../../shared/purchase/product-categories.js';
import {ORDERS, createApi, reason} from '../../shared/purchase/purchases-api.js';
import {DURABLE, connect, extraText, kindText, moneyText, pieces, platformText, setItemCount} from '../../shared/purchase/purchases-model.js';
import {thingAliases} from '../../shared/purchase/thing-aliases.js';
import {attributeFacts, attributeRows} from '../../shared/attributes/attribute-rows.js';
import {attributeStore} from '../../shared/attributes/attributes.js';
import {productTags} from '../../shared/purchase/product-tags.js';
import {recordStore} from '../../shared/attributes/records.js';
import {NO_TOP, THING, boughtOf, connectDetails, countByTop, detailsOf, findRows, firstThingKeys, kindTabs, nameOf, recordRows, recordsByThing, siblings, thingEntries, thingRows} from '../../shared/attributes/things-model.js';

const PAGE = 30; // 한 쪽의 줄 수
const TOP = 3;   // 개수를 따로 보이는 카테고리. 나머지는 '그 외'
const year = new Intl.DateTimeFormat('en', {timeZone:'Asia/Seoul', year:'numeric'});
const day = new Intl.DateTimeFormat('ko-KR', {timeZone:'Asia/Seoul', month:'long', day:'numeric'});
const fullDay = new Intl.DateTimeFormat('ko-KR', {timeZone:'Asia/Seoul', year:'numeric', month:'long', day:'numeric'});
const moment = new Intl.DateTimeFormat('ko-KR', {timeZone:'Asia/Seoul', month:'long', day:'numeric', hour:'numeric', minute:'2-digit'});
const dayText = at => { const date = new Date(at.length === 10 ? at + 'T00:00:00+09:00' : at); return Number.isNaN(+date) ? at : (year.format(date) === year.format(new Date()) ? day : fullDay).format(date); };
const clock = new Intl.DateTimeFormat('ko-KR', {timeZone:'Asia/Seoul', hour:'numeric', minute:'2-digit'});
const known = words => words.filter(Boolean).join(' · ');
const num = count => count.toLocaleString('ko-KR');
// 산 개수(1개면 비운다)와, 그것을 뺀 옵션
const countText = line => line.quantity > 1 ? num(line.quantity) + '개' : '';
const optionText = line => extraText(line).split(', ').filter(part => part !== countText(line)).join(', ');

// only: 목록 없이 이 물건의 팝업만 연다(타임라인의 직접 입력). 닫히고 저장이 끝나면 onClose
export function mountThings({client, label, hrefOf, only = null, onClose}) {
  const element = page({className:'things-page'});
  const notice = createNotice(element);
  const stop = new AbortController();
  const call = createApi(client, stop.signal), callOrders = createApi(client, stop.signal, ORDERS);
  const store = attributeStore(client), records = recordStore(client), files = createFiles(client), aliases = thingAliases(client), categories = productCategories(client), tags = productTags(client);
  const head = pageHead(label, {onRefresh:() => void load()});
  const box = card(null, {className:'ui-card-flat'}), search = searchBox('물건'), kindSlot = el('div'), tileSlot = el('div'), bar = el('div', null, 'thing-bar'), list = el('div', null, 'thing-list');
  let at = 0, kind = DURABLE, top = '', all = false, stay = new Set();
  const pager = createListPager(list, '물건 페이지', step => { at += step; draw(); revealPageTop(list, true); });
  const owning = chips([{value:'', label:'소유'}, {value:'all', label:'전체'}], {selected:'', label:'소유', onChange(value) { all = Boolean(value); at = 0; stay = new Set(); draw(); }});
  bar.append(owning.element, el('span', '소유'));
  box.append(kindSlot, tileSlot, controls(search, head.actions), bar, list, pager.element);
  if (!only) element.append(head.element, box);
  search.addEventListener('input', () => { at = 0; draw(); });

  // ── 읽기 ──
  let state = null, orders = [], written = null, noted = [], data = null, details = null, entries = [], notes = new Map();
  async function load() {
    head.setBusy(true);
    notice.busy('불러오는 중…');
    try {
      await saving;
      [state, {orders}, written, noted] = await Promise.all([call('read'), callOrders('read').catch(() => ({orders:[]})), store.read(), records.read(), aliases.read(), categories.read(), tags.read()]);
      notice.clear('busy');
      take();
    } catch (error) {
      if (!stop.signal.aborted) notice.bad(reason(error, '물건을 불러오지 못했어요. 새로고침을 눌러 주세요.'));
    } finally { head.setBusy(false); }
  }
  function take() {
    if (stop.signal.aborted) return;
    categories.take(state.categories);
    data = connect({...state, orders}, aliases.list);
    details = connectDetails(data, written);
    notes = recordsByThing(noted);
    entries = thingEntries(data);
    redraw();
  }
  // 쓰는 중인 칸을 새로 그리면 한글 조합이 끊긴다. 칸을 나온 뒤에 그린다
  let stale = false;
  const typing = () => sheet.isOpen && sheet.body.contains(document.activeElement) && document.activeElement.matches('input:not([type=file])');
  function redraw() {
    draw();
    shown?.rows?.sync();
    if (typing()) { stale = true; return; }
    if (sheet.isOpen && shown) paint();
  }

  // ── 목록 ──
  function draw() {
    if (!data) return;
    const tabs = kindTabs(entries);
    if (!tabs.some(one => one.value === kind)) kind = DURABLE;
    const {element:kinds} = chips(tabs.map(({value, label:text, count}) => ({value, label:`${text} ${num(count)}`})), {selected:kind, label:'구분', tabs:true, onChange(value) { kind = value; top = ''; at = 0; stay = new Set(); draw(); }});
    kindSlot.replaceChildren(kinds);
    const rows = thingRows(entries, details, notes, {kind, all, stay}), counts = countByTop(rows, categories.topOf, all);
    if (top && !counts.some(([key]) => key === top)) top = '';
    tileSlot.replaceChildren(...counts.length ? [tiles(counts)] : []);
    const found = findRows(rows, details, notes, {top, typed:search.value, topOf:categories.topOf, categoryText:categories.fullText, data, tags:tags.list}), pages = Math.max(Math.ceil(found.length / PAGE), 1);
    at = Math.min(at, pages - 1);
    list.replaceChildren(...found.slice(at * PAGE, (at + 1) * PAGE).map(listRow), ...found.length ? [] : [empty('물건이 없어요.')]);
    pager.update(at, at < pages - 1, pages);
  }
  const topText = key => key === NO_TOP ? '미분류' : categories.text(key);
  const choose = key => { top = top === key ? '' : key; at = 0; draw(); };
  // 많은 셋과 나머지. 나머지에서 고르면 그 자리에 고른 것이 보인다
  function tiles(counts) {
    const node = el('div', null, 'thing-tiles'), rest = counts.length > TOP + 1 ? counts.slice(TOP) : [], picked = rest.find(([key]) => key === top);
    const tile = (text, count, on, onClick) => { const one = press(null, 'thing-tile', onClick); one.append(el('b', num(count)), el('span', text)); one.setAttribute('aria-pressed', String(on)); return one; };
    node.setAttribute('role', 'group');
    node.setAttribute('aria-label', '카테고리');
    node.append(...(rest.length ? counts.slice(0, TOP) : counts).map(([key, count]) => tile(topText(key), count, key === top, () => choose(key))),
      ...rest.length ? [tile(picked ? topText(picked[0]) : `그 외 ${rest.length}개`, picked?.[1] ?? rest.reduce((sum, [, count]) => sum + count, 0), Boolean(picked), () => { if (picked) choose(picked[0]); else openTops(counts); })] : []);
    return node;
  }
  const topBox = popup({title:'카테고리', className:'thing-tops'});
  function openTops(counts) {
    topBox.body.replaceChildren(...counts.map(([key, count]) => {
      const node = press(null, 'thing-top', () => { topBox.close(); choose(key); }), line = el('i');
      line.style.setProperty('--w', count / counts[0][1]);
      node.append(el('span', topText(key)), el('b', num(count)), line);
      node.setAttribute('aria-pressed', String(key === top));
      return node;
    }));
    topBox.open();
  }
  const noteText = one => one.text || one.files[0]?.name || '';
  function listRow(row) {
    const node = el('div', null, 'thing-row'), name = press(null, 'thing-name', () => open(row.thing.id)), many = row.things.length > 1;
    const last = notes.get(row.thing.id)?.find(one => one.type !== 'buy');
    name.append(el('b', nameOf(row)), el('small', known([row.thing.alias && row.product.name, categories.lineText(row.product.category), last && `${noteText(last)} ${dayText(last.date)}`])));
    if (!many) { node.append(name, ownSwitch(row)); return node; }
    const owned = row.things.filter(thing => thing.owned).length, some = press(`${num(owned)}/${num(row.things.length)}`, 'buy-link', () => open(row.thing.id, 'product'));
    some.setAttribute('aria-label', `${nameOf(row)} 소유 ${row.things.length}개 중 ${owned}개`);
    node.append(name, some);
    return node;
  }
  function press(text, className, onClick) {
    const node = el('button', text, className);
    node.type = 'button';
    node.addEventListener('click', onClick);
    return node;
  }

  // ── 팝업 ── shown: {id: 물건 번호, line: 그 물건을 산 줄, tab, rows: 속성 줄, draft·held: 쓰던 기록, owned: 소유를 바꾼 기록}
  let shown = null, inner = null;
  const sheet = popup({className:'thing-sheet', changed:() => Boolean(shown?.rows?.changed() || shown?.draft.trim() || shown?.held.length), onSubmit:() => { if (shown?.tab === 'log') void writeNote(); },
    onClose() { shown = null; if (only) void saving.then(() => onClose?.()); }});
  sheet.body.addEventListener('focusout', () => setTimeout(() => { if (stale && sheet.isOpen && !typing()) paint(); }, 250));
  const jump = el('a'); // 팝업은 화면 밖에 있어서, 다른 화면으로 가는 누름을 화면 안의 이 링크가 대신한다
  jump.hidden = true;
  element.append(jump);
  const entryOf = id => entries.find(({thing}) => thing.id === id);
  function open(id, tab = 'thing') {
    shown = {id, line:entryOf(id)?.line?.id ?? null, tab, draft:'', held:[], owned:null};
    paint();
    sheet.open();
  }
  function paint() {
    let entry = entryOf(shown.id);
    const {scrollTop} = sheet.body;
    stale = false;
    // 물건 수를 줄여 이 물건이 없어지면 같은 줄의 첫 물건을 보인다
    if (!entry && shown.line && (entry = entries.find(one => one.line?.id === shown.line))) Object.assign(shown, {id:entry.thing.id, rows:null, owned:null});
    if (!entry) { sheet.heading.textContent = ''; sheet.body.replaceChildren(empty('그사이 기록이 바뀌었어요. 닫고 다시 골라 주세요.')); return; }
    const mine = (notes.get(shown.id) ?? []).filter(one => one.type !== 'buy').length;
    const {element:tabs} = chips([['thing', '물건'], ['log', mine ? `기록 ${num(mine)}` : '기록'], ['product', '프로덕트'], ...entry.line ? [['order', '주문']] : []].map(([value, text]) => ({value, label:text})),
      {selected:shown.tab, label:'물건 보기', tabs:true, onChange(value) { shown.tab = value; paint(); sheet.body.scrollTop = 0; }});
    const panel = el('div', null, 'thing-panel');
    tabs.classList.add('buy-tabs');
    panel.append(...PANELS[shown.tab](entry));
    sheet.heading.textContent = nameOf(entry);
    sheet.body.replaceChildren(tabs, panel);
    sheet.body.scrollTop = scrollTop;
    void files.show(panel);
  }
  const fact = (name, value) => { const node = el('div', null, 'thing-fact'); node.append(el('span', name), typeof value === 'string' ? el('b', value) : value); return node; };
  const section = title => { const node = el('div', null, 'thing-head'); node.append(el('h3', title)); return node; };
  const PANELS = {
    thing(entry) {
      const alias = el('input', null, 'control'), owned = el('div', null, 'thing-line');
      Object.assign(alias, {value:entry.thing.alias ?? '', placeholder:entry.product.name, maxLength:100});
      alias.addEventListener('change', () => setAlias(entry.thing.id, alias.value));
      alias.addEventListener('keydown', event => { if (event.key === 'Enter' && !event.isComposing) { event.preventDefault(); alias.blur(); } });
      owned.append(el('span', '소유'), ownSwitch(entry));
      shown.rows ??= rowsOf(entry.thing.id);
      const {line} = entry;
      return [field('별칭', alias), owned, ...line ? countRows(line, count => setCount(line, count)) : [], shown.rows.element];
    },
    log(entry) {
      const view = shown, text = el('input', null, 'control'), line = el('div', null, 'note-write'), cell = el('div', null, 'attr-value');
      Object.assign(text, {value:view.draft, placeholder:'기록', maxLength:500, autocomplete:'off'});
      text.setAttribute('aria-label', '기록');
      text.addEventListener('input', () => { view.draft = text.value; });
      cell.append(text, clip(picked => { view.held.push(...picked); paint(); }, big => notice.bad(`파일은 하나에 50MB까지 넣을 수 있어요. ${big.map(file => file.name).join(', ')}`)));
      line.append(cell, button('저장', {primary:true, submit:true}));
      if (!view.owned) void readOwned(view);
      return [line, ...view.held.length ? [heldChips(view.held)] : [], ...recordRows(entry.line, notes.get(entry.thing.id) ?? [], view.owned ?? []).map(noteRow)];
    },
    product(entry) {
      const {product, line, thing} = entry, others = siblings(entries, entry), name = line ? press(product.name, 'buy-link', () => void openProduct(line)) : product.name;
      return [fact('프로덕트명', name), ...product.kind ? [fact('구분', kindText(product.kind))] : [], ...product.category ? [fact('카테고리', categoryLine(categories.trail(product.category)))] : [],
        ...attributeFacts(detailsOf(details, {thing, product}).shared, files),
        ...others.length ? [section(`다른 물건 ${num(others.length)}`), ...others.map(other)] : []];
    },
    order({line}) {
      const {sold, box:sent} = boughtOf(line), option = optionText(line), link = el('a', '주문', 'buy-link');
      link.href = hrefOf('purchases') + '?' + new URLSearchParams({order:line.order_id});
      link.addEventListener('click', event => {
        if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        sheet.close();
        jump.href = link.href;
        jump.click();
      });
      const values = [['산 날', line.at && dayText(line.at)], ['산 곳', platformText(line)], ['옵션', option], ['개수', countText(line)], ['금액', moneyText(sold?.amount, line.order?.currency)],
        ['택배', sent && known([sent.carrier, sent.invoice_no])], ['발송', sent?.shipped_at && moment.format(new Date(sent.shipped_at))], ['도착', sent?.delivered_at && moment.format(new Date(sent.delivered_at))]];
      return [...values.filter(([, value]) => value).map(([name, value]) => fact(name, value)), link];
    },
  };
  function noteRow({at:when, text, small, files:attached = [], record}) {
    const node = el('div', null, 'note'), words = el('div');
    if (text) words.append(el(record ? 'b' : 'span', text));
    if (small) words.append(el('small', small));
    if (attached.length) words.append(files.chips(attached));
    const time = el('time', dayText(when));
    if (when.length > 10) time.append(el('span', clock.format(new Date(when)))); // 날짜까지만 아는 것은 날짜만
    node.append(time, words);
    if (record) {
      node.dataset.mine = '';
      const cross = press(null, 'note-cross', () => removeNote(record));
      cross.setAttribute('aria-label', `${noteText(record)} 지우기`);
      cross.append(icon('close'));
      node.append(cross);
    }
    return node;
  }
  function other(entry) {
    const node = el('div', null, 'thing-line'), words = el('div'), {thing, line} = entry, several = line?.things.length > 1;
    const small = line ? known([optionText(line), line.at && dayText(line.at), several && line.things.indexOf(thing) + 1 + '번']) : '';
    words.append(press(nameOf(entry), 'buy-link', () => { open(thing.id); }), ...small ? [el('small', small)] : []);
    node.append(words, ownSwitch(entry, small));
    return node;
  }
  // 프로덕트 팝업은 구매 화면의 것을 이 창 위에 그대로 연다
  async function openProduct(line) {
    try {
      const {mountPurchases} = await import('../purchases/purchases.js');
      if (stop.signal.aborted) return;
      inner?.dispose();
      inner?.element.remove();
      inner = mountPurchases({client, label:'프로덕트', only:line.id, onClose() { if (!stop.signal.aborted) void load(); }});
      element.append(inner.element);
    } catch { notice.bad('창을 열지 못했어요. 프로덕트 화면에서 열어 주세요.'); }
  }
  async function readOwned(view) {
    view.owned = [];
    try { view.owned = await records.owned(view.id); } catch { return; } // 다음에 다시 열면 읽는다
    if (shown === view && view.tab === 'log' && view.owned.length) { if (typing()) stale = true; else paint(); }
  }

  // ── 적기 ──
  let saving = Promise.resolve(), waiting = 0;
  function ownSwitch(entry, small = '') {
    const node = press(null, 'buy-switch', () => setOwned(entry.thing, !entry.thing.owned));
    node.setAttribute('role', 'switch');
    node.setAttribute('aria-checked', String(Boolean(entry.thing.owned)));
    node.setAttribute('aria-label', [nameOf(entry), small, '소유'].filter(Boolean).join(' '));
    return node;
  }
  // 차례대로 하나씩 보내고, 화면에는 먼저 보인다
  function send(work) {
    waiting++;
    const done = saving.then(work);
    saving = done.then(result => {
      state = result.state;
      if (shown) shown.owned = null;
      if (!--waiting) take(); // 뒤에 더 누른 것이 있으면 마지막 결과만 옮긴다
    }, async error => {
      waiting--;
      if (stop.signal.aborted) return;
      notice.endUndo();
      try { state = await call('read'); take(); } catch { /* 아래 안내가 다시 누르라고 알린다 */ }
      notice.bad(reason(error, '저장하지 못했어요. 다시 눌러 주세요.'));
    });
    return done;
  }
  function setOwned(thing, owned) {
    Object.assign(thing, {owned, owned_by:'input'});
    stay.add(thing.id);
    const done = send(() => call('save', {answers:[{thing:thing.id, owned}]}));
    done.catch(() => {});
    redraw();
    notice.undo(owned ? '소유를 켰어요' : '소유를 껐어요', () => {
      notice.endUndo();
      done.then(({change}) => send(() => call('undo', {change}))).catch(() => {});
    });
  }
  function setCount(line, count) {
    setItemCount(data, line, count);
    entries = thingEntries(data);
    const done = send(() => call('save', {answers:[{order_id:line.order_id, line_no:line.line_no, item_count:count}]}));
    done.catch(() => {});
    redraw();
    notice.undo(`물건 ${num(pieces(line))}개로 고쳤어요`, () => {
      notice.endUndo();
      done.then(({change}) => send(() => call('undo', {change}))).catch(() => {});
    });
  }
  // 비우면 다시 프로덕트명을 따라간다
  function setAlias(id, typed) {
    const alias = typed.trim() || null, before = entryOf(id)?.thing.alias ?? null;
    if (alias === before) return;
    const put = value => quiet(async () => { await aliases.set(id, value); take(); });
    void put(alias).then(ok => { if (ok) notice.undo(alias ? '별칭을 저장했어요' : '별칭을 지웠어요', () => { notice.endUndo(); void put(before); }); });
  }
  function quiet(work, busy = '저장 중…') {
    const done = saving.then(async () => {
      notice.busy(busy);
      try { await work(); notice.clear('busy'); return true; } catch {
        if (!stop.signal.aborted) { notice.endUndo(); notice.bad('저장하지 못했어요. 다시 눌러 주세요.'); }
        return false;
      }
    });
    saving = done;
    return done;
  }
  const rowsOf = id => attributeRows({
    table:THING, id:() => id, store, files, notice, values:() => details.byThing.get(id) ?? [], details:() => details, first:() => firstThingKeys(details, {id}),
    async reload() { written = await store.read(); details = connectDetails(data, written); },
    onSaved:() => draw(),
    remember(text, back) { notice.undo(text, () => { notice.endUndo(); back(); }); },
  });
  async function writeNote() {
    const view = shown, text = view.draft.trim(), held = [...view.held];
    if (!text && !held.length || view.writing) return;
    view.writing = true;
    let made = null;
    const ok = await quiet(async () => {
      const ids = [];
      for (const file of held) ids.push((await files.add(file)).id);
      made = await records.add(view.id, text, ids);
      Object.assign(view, {draft:'', held:[]});
      noted = await records.read();
    }, held.length ? '올리는 중…' : undefined);
    view.writing = false;
    if (!ok) return;
    document.activeElement?.blur?.(); // 비운 칸을 새로 그린다
    take();
    notice.undo('기록했어요', () => { notice.endUndo(); void quiet(async () => { await records.remove(made); noted = await records.read(); take(); }); });
  }
  function removeNote({fact_id:id, date, text, files:attached, things:[thing]}) {
    void quiet(async () => { await records.remove(id); noted = await records.read(); take(); }, '지우는 중…').then(ok => {
      if (ok) notice.undo('지웠어요', () => { notice.endUndo(); void quiet(async () => { await records.add(thing, text, attached.map(file => file.id), date); noted = await records.read(); take(); }); });
    });
  }

  void load().then(() => { if (only && data && !stop.signal.aborted) open(only); });
  return {element, dispose() { stop.abort(); notice.endUndo(); inner?.dispose(); topBox.close(); topBox.element.remove(); sheet.close(); sheet.element.remove(); }};
}
