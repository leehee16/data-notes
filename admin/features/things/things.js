// 물건: 가진 물건 하나를 열면 어떤 물건인지, 언제 어디서 샀는지를 한곳에서 보고 상세정보를 바로 적는다.
// 산 기록과 소유는 구매 화면과 같은 창구(purchases-api.js)로 읽고 적는다. 상세정보는 hojin-apps의 purchase 스키마에 적는다(attributes.js).
import {addButton, button, card, chips, controls, el, empty, field, page, pageHead, searchBox} from '../../design/ui.js';
import {createListPager, revealPageTop} from '../../design/list-pager.js';
import {createNotice} from '../../design/notice.js';
import {popup} from '../../design/popup.js';
import {writerName} from '../../design/badges.js';
import {productCategories} from '../purchases/product-categories.js';
import {ORDERS, createApi, reason} from '../purchases/purchases-api.js';
import {connect, extraText, moneyText, platformText, tagNumber} from '../purchases/purchases-model.js';
import {thingAliases} from '../purchases/thing-aliases.js';
import {attributeStore} from './attributes.js';
import {categoryKeys} from './category-keys.js';
import {PRODUCT, THING, connectDetails, detailsOf, findKey, findRows, firstKeys, misfitText, nameOf, siblings, suggestKeys, thingEntries, thingRows, topCategories, usualTable, valueText} from './things-model.js';

const PAGE = 30; // 한 쪽의 줄 수
const day = new Intl.DateTimeFormat('ko-KR', {timeZone:'Asia/Seoul', year:'numeric', month:'long', day:'numeric'});
const whenText = line => line?.at ? day.format(new Date(line.at)) : '';
const known = words => words.filter(Boolean).join(' · ');
// 산 개수(1개면 비운다)와, 그것을 뺀 옵션
const countText = line => line.quantity > 1 ? line.quantity.toLocaleString('ko-KR') + '개' : '';
const optionText = line => extraText(line).split(', ').filter(part => part !== countText(line)).join(', ');

export function mountThings({client, label, hrefOf}) {
  const element = page({className:'things-page'});
  const notice = createNotice(element);
  const stop = new AbortController();
  const call = createApi(client, stop.signal), callOrders = createApi(client, stop.signal, ORDERS);
  const store = attributeStore(client), aliases = thingAliases(client), categories = productCategories(client);
  const head = pageHead(label, {onRefresh:() => void load()});
  const box = card(null), search = searchBox('물건'), chipBox = el('div'), list = el('div', null, 'thing-list');
  let at = 0, category = '';
  const pager = createListPager(list, '물건 페이지', step => { at += step; draw(); revealPageTop(list, true); });
  box.append(controls(search, head.actions), chipBox, list, pager.element);
  element.append(head.element, box);
  search.addEventListener('input', () => { at = 0; draw(); });

  // ── 읽기 ──
  let state = null, orders = [], written = null, data = null, details = null, entries = [];
  async function load() {
    head.setBusy(true);
    notice.busy('불러오는 중…');
    try {
      await saving;
      [state, {orders}, written] = await Promise.all([call('read'), callOrders('read').catch(() => ({orders:[]})), store.read(), aliases.read(), categories.read()]);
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
    entries = thingEntries(data);
    draw();
    if (sheet.isOpen && !shown.form) paint();
  }

  // ── 목록 ──
  function draw() {
    if (!data) return;
    const rows = thingRows(entries, details), tops = topCategories(rows, categories.topOf);
    const choices = [{value:'', label:'전체'}, ...tops.map(key => ({value:key, label:categories.text(key)}))];
    if (!choices.some(one => one.value === category)) category = '';
    if (chipBox.dataset.shown !== JSON.stringify(choices)) {
      chipBox.dataset.shown = JSON.stringify(choices);
      chipBox.replaceChildren(chips(choices, {selected:category, label:'카테고리', scroll:true, onChange(value) { category = value; at = 0; draw(); }}).element);
    }
    const found = findRows(rows, details, {category, typed:search.value, topOf:categories.topOf, categoryText:categories.fullText}), pages = Math.max(Math.ceil(found.length / PAGE), 1);
    at = Math.min(at, pages - 1);
    list.replaceChildren(...found.slice(at * PAGE, (at + 1) * PAGE).map(listRow), ...found.length ? [] : [empty('물건이 없어요.')]);
    pager.update(at, at < pages - 1, pages);
  }
  function listRow(row) {
    const node = press(null, 'thing-row', () => open(row.thing.id)), {own, shared} = detailsOf(details, row);
    const small = [...own, ...shared].slice(0, 2).map(one => `${one.attribute.name} ${valueText(one)}`).join(' · ') || whenText(row.line);
    node.append(el('b', nameOf(row)), ...row.count > 1 ? [el('span', row.count.toLocaleString('ko-KR') + '개')] : [], ...small ? [el('small', small)] : []);
    return node;
  }
  function press(text, className, onClick) {
    const node = el('button', text, className);
    node.type = 'button';
    node.addEventListener('click', onClick);
    return node;
  }

  // ── 팝업 ── shown: {id: 물건 번호, form: 적는 중인 것}
  let shown = null;
  const sheet = popup({className:'thing-sheet', changed:() => Boolean(shown?.form?.changed()), onSubmit:() => void shown?.form?.submit(), onClose() { shown = null; }});
  const jump = el('a'); // 팝업은 화면 밖에 있어서, 다른 화면으로 가는 누름을 화면 안의 이 링크가 대신한다
  jump.hidden = true;
  element.append(jump);
  function open(id) {
    shown = {id};
    paint();
    sheet.open();
  }
  function paint() {
    const entry = entries.find(({thing}) => thing.id === shown.id), {scrollTop} = sheet.body;
    if (!entry) { sheet.heading.textContent = ''; sheet.body.replaceChildren(empty('그사이 기록이 바뀌었어요. 닫고 다시 골라 주세요.')); return; }
    const {thing, line} = entry, {own, shared} = detailsOf(details, entry), others = siblings(entries, entry);
    sheet.heading.textContent = nameOf(entry);
    const owned = el('div', null, 'thing-line');
    owned.append(el('span', '소유'), ownSwitch(entry));
    const plus = addButton('상세정보 추가');
    plus.setAttribute('aria-expanded', String(Boolean(shown.form)));
    plus.addEventListener('click', () => { shown.form = shown.form ? null : detailForm(entry); paint(); shown.form?.focus(); });
    sheet.body.replaceChildren(owned, section('상세정보', plus),
      ...shown.form ? [shown.form.element] : [],
      ...own.length ? [el('p', '이 물건', 'thing-sub'), ...facts(entry, THING, own)] : [],
      ...shared.length ? [el('p', '같은 프로덕트 모두', 'thing-sub'), ...facts(entry, PRODUCT, shared)] : [],
      ...!own.length && !shared.length && !shown.form ? [empty('상세정보가 없어요.')] : [],
      ...line ? [section('구매'), bought(line)] : [],
      ...others.length ? [section(`같은 프로덕트의 물건 ${others.length.toLocaleString('ko-KR')}`), ...others.map(other)] : []);
    sheet.body.scrollTop = shown.form ? 0 : scrollTop;
  }
  function section(title, action) {
    const node = el('div', null, 'thing-head');
    node.append(el('h3', title), ...action ? [action] : []);
    return node;
  }
  // 키와 값. 누르면 고친다. 쓴 사람과 출처가 같은 것이 이어지면 맨 아래에 한 번만
  function facts(entry, table, values) {
    return values.flatMap((one, i) => {
      const node = press(null, 'thing-fact', () => { shown.form = detailForm(entry, {table, value:one}); paint(); shown.form.focus(); }), next = values[i + 1];
      node.append(el('span', one.attribute.name), el('b', valueText(one)));
      if (next?.written_by === one.written_by && next.source_url === one.source_url) return [node];
      const by = el('small', null, 'thing-by');
      by.append(writerName(one.writer?.name ?? '', one.writer?.badge));
      if (one.source_url) {
        const link = el('a', new URL(one.source_url).hostname.replace(/^www\./, ''));
        Object.assign(link, {href:one.source_url, target:'_blank', rel:'noopener'});
        by.append(' · ', link);
      }
      return [node, by];
    });
  }
  function bought(line) {
    const node = el('div', null, 'thing-line'), words = el('div'), link = el('a', '주문', 'buy-link');
    const sold = line.order?.lines?.find(one => one.line_no === line.line_no), option = optionText(line);
    words.append(el('span', whenText(line)), el('small', known([platformText(line), [countText(line), moneyText(sold?.amount, line.order?.currency)].filter(Boolean).join(' ')])), ...option ? [el('small', option)] : []);
    link.href = hrefOf('purchases') + '?' + new URLSearchParams({order:line.order_id});
    link.addEventListener('click', event => {
      if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      sheet.close();
      jump.href = link.href;
      jump.click();
    });
    node.append(words, link);
    return node;
  }
  function other(entry) {
    const node = el('div', null, 'thing-line'), words = el('div'), {thing, line} = entry, several = line?.things.length > 1;
    const small = line ? known([optionText(line), whenText(line), several && line.things.indexOf(thing) + 1 + '번']) : '';
    words.append(press(nameOf(entry), 'buy-link', () => { shown = {id:thing.id}; paint(); sheet.body.scrollTop = 0; }), ...small ? [el('small', small)] : []);
    node.append(words, ownSwitch(entry, small));
    return node;
  }

  // ── 키 관리 ──
  let manager = null;
  function manageKeys({product}) {
    manager = categoryKeys(client, {
      notice, category:product.category, nameOf:categories.text, details:() => details,
      async reload() { written = await store.read(); take(); shown?.form?.refresh(); },
      onClosed() { manager = null; },
    });
  }

  // ── 적기 ──
  let saving = Promise.resolve();
  function ownSwitch(entry, small = '') {
    const node = press(null, 'buy-switch', () => setOwned(entry.thing, !entry.thing.owned));
    node.setAttribute('role', 'switch');
    node.setAttribute('aria-checked', String(Boolean(entry.thing.owned)));
    node.setAttribute('aria-label', [nameOf(entry), small, '소유'].filter(Boolean).join(' '));
    return node;
  }
  // 차례대로 하나씩 보내고, 화면에는 먼저 보인다
  function send(work) {
    const done = saving.then(work);
    saving = done.then(result => { state = result.state; take(); }, async error => {
      if (stop.signal.aborted) return;
      notice.endUndo();
      try { state = await call('read'); take(); } catch { /* 아래 안내가 다시 누르라고 알린다 */ }
      notice.bad(reason(error, '저장하지 못했어요. 다시 눌러 주세요.'));
    });
    return done;
  }
  function setOwned(thing, owned) {
    Object.assign(thing, {owned, owned_by:'input'});
    const done = send(() => call('save', {answers:[{thing:thing.id, owned}]}));
    done.catch(() => {});
    draw();
    if (sheet.isOpen) paint();
    notice.undo(owned ? '소유를 켰어요' : '소유를 껐어요', () => {
      notice.endUndo();
      done.then(({change}) => send(() => call('undo', {change}))).catch(() => {});
    });
  }
  async function setValue(table, ids, name, value) {
    await store.save(table, ids, name, value);
    written = await store.read();
  }
  // 상세정보 하나를 적는 칸. editing이 있으면 그 값을 고치고(키와 적는 곳은 그대로), 없으면 새로 적는다
  function detailForm(entry, editing = null) {
    const node = el('div', null, 'thing-form'), key = el('input', null, 'control'), value = el('input', null, 'control');
    const found = el('div', null, 'ui-chips'), places = el('div', null, 'buy-kinds thing-places'), start = editing ? editing.value.value : '';
    let table = editing?.table ?? THING, picked = false, busy = false;
    Object.assign(key, {maxLength:40, autocomplete:'off', name:'attribute'});
    Object.assign(value, {maxLength:500, autocomplete:'off', name:'value', value:start});
    const unitText = unit => unit ? ` (${unit})` : '';
    const valueField = field(editing ? editing.value.attribute.name + unitText(editing.value.attribute.unit) : '값', value);
    const attribute = () => editing?.value.attribute ?? findKey(details, key.value);
    const choices = [[THING, '이 물건'], [PRODUCT, '같은 프로덕트 모두']].map(([kind, text]) => [kind, press(text, 'button buy-kind', () => { picked = true; place(kind); })]);
    const place = kind => { table = kind; for (const [one, node] of choices) node.setAttribute('aria-pressed', String(one === kind)); };
    const settle = () => {
      valueField.firstChild.textContent = '값' + unitText(attribute()?.unit);
      if (!picked) place(usualTable(details, attribute()));
    };
    const suggest = () => {
      found.replaceChildren(...suggestKeys(details, key.value, firstKeys(details, entry)).map(one => press(one.name, 'ui-chip', () => { key.value = one.name; suggest(); value.focus(); })));
      if (attribute()) found.replaceChildren(); // 있는 키를 다 쳤다
      settle();
    };
    key.addEventListener('input', suggest);
    places.append(...choices.map(([, node]) => node));
    const actions = el('div', null, 'thing-actions');
    if (editing?.value.mine) actions.append(button('지우기', {className:'button-quiet', onClick:() => void save('')}));
    if (!editing) actions.append(button('키 관리', {className:'button-quiet', onClick:() => manageKeys(entry)}));
    actions.append(button('저장', {primary:true, submit:true}));
    node.append(...editing ? [] : [field('키', key), found], valueField, ...editing ? [] : [places], actions);
    if (!editing) suggest();

    async function save(text) {
      if (busy) return;
      const {product, thing} = entry, name = attribute()?.name ?? key.value.trim();
      const now = (table === THING ? details.byThing.get(thing.id) : details.byProduct.get(product.id))?.find(one => one.attribute.name === name);
      const ids = table === THING ? [thing.id] : [...new Set([tagNumber(data, product), ...now?.ids ?? []])], before = now?.mine ? now.value : '';
      busy = true;
      notice.busy('저장 중…');
      try {
        await setValue(table, ids, name, text);
        notice.clear('busy');
      } catch (error) {
        busy = false;
        if (stop.signal.aborted) return;
        notice.endUndo(); // 떠 있던 되돌리기가 안내를 가리지 않게
        const misfit = error.code === 'PT422' && attribute();
        notice.bad(misfit ? misfitText(misfit) : '저장하지 못했어요. 다시 눌러 주세요.');
        return;
      }
      if (shown?.form === form) shown.form = null;
      take();
      notice.undo(text ? '저장했어요' : '지웠어요', async () => {
        notice.endUndo();
        try { await setValue(table, ids, name, before); take(); } catch { if (!stop.signal.aborted) notice.bad('되돌리지 못했어요. 다시 적어 주세요.'); }
      });
    }
    const form = {
      element:node,
      changed:() => Boolean(key.value.trim()) || value.value.trim() !== start,
      refresh:() => { if (!editing) suggest(); },
      focus:() => (editing ? value : key).focus({preventScroll:true}),
      submit() {
        const text = value.value.trim();
        if (!editing && !key.value.trim()) { key.focus(); return; }
        if (!text) { value.focus(); return; }
        return save(text);
      },
    };
    return form;
  }

  void load();
  return {element, dispose() { stop.abort(); notice.endUndo(); manager?.close(); sheet.close(); sheet.element.remove(); }};
}
