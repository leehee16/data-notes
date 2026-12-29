// 물건: 가진 물건 하나를 열면 어떤 물건인지, 언제 어디서 샀는지를 한곳에서 본다. 상세정보는 프로덕트의 것이라 여기서는 보기만 하고(적는 곳은 프로덕트 팝업), 이 물건에만 맞는 키와 값만 적는다.
// 산 기록과 소유는 구매 화면과 같은 창구(purchases-api.js)로 읽고 적는다. 상세정보는 hojin-apps의 purchase 스키마에 적는다(attributes.js).
import {addButton, card, chips, controls, el, empty, page, pageHead, searchBox} from '../../design/ui.js';
import {createListPager, revealPageTop} from '../../design/list-pager.js';
import {createNotice} from '../../design/notice.js';
import {popup} from '../../design/popup.js';
import {productCategories} from '../purchases/product-categories.js';
import {ORDERS, createApi, reason} from '../purchases/purchases-api.js';
import {connect, extraText, moneyText, platformText} from '../purchases/purchases-model.js';
import {thingAliases} from '../purchases/thing-aliases.js';
import {attributeStore} from './attributes.js';
import {detailForm, detailRows} from './details-view.js';
import {THING, connectDetails, detailsOf, findRows, firstThingKeys, nameOf, siblings, thingEntries, thingRows, topCategories, valueText} from './things-model.js';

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
    const plus = addButton('이 물건에 추가');
    plus.setAttribute('aria-expanded', String(Boolean(shown.form)));
    plus.addEventListener('click', () => { shown.form = shown.form ? null : formOf(entry); paint(); shown.form?.focus(); });
    sheet.body.replaceChildren(owned,
      section('상세정보'), ...shared.length ? detailRows(shared) : [empty('상세정보가 없어요.')],
      section('이 물건', plus), ...shown.form ? [shown.form.element] : [],
      ...detailRows(own, one => { shown.form = formOf(entry, one); paint(); shown.form.focus(); }),
      ...line ? [section('구매'), bought(line)] : [],
      ...others.length ? [section(`같은 프로덕트의 물건 ${others.length.toLocaleString('ko-KR')}`), ...others.map(other)] : []);
    sheet.body.scrollTop = scrollTop;
  }
  function section(title, action) {
    const node = el('div', null, 'thing-head');
    node.append(el('h3', title), ...action ? [action] : []);
    return node;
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
  // 이 물건의 값 하나를 적는 칸. editing이 있으면 그 값을 고친다
  function formOf({thing}, editing = null) {
    let name = '', before = '';
    const put = async text => { await store.save(THING, [thing.id], name, text); written = await store.read(); };
    const form = detailForm({
      details:() => details, first:() => firstThingKeys(details, thing), editing, notice,
      save(typed, text) {
        const now = details.byThing.get(thing.id)?.find(one => one.attribute.name === typed);
        name = typed;
        before = now?.mine ? now.value : '';
        return put(text);
      },
      onSaved(text) {
        if (shown?.form === form) shown.form = null;
        take();
        notice.undo(text ? '저장했어요' : '지웠어요', async () => {
          notice.endUndo();
          try { await put(before); take(); } catch { if (!stop.signal.aborted) notice.bad('되돌리지 못했어요. 다시 적어 주세요.'); }
        });
      },
    });
    return form;
  }

  void load();
  return {element, dispose() { stop.abort(); notice.endUndo(); sheet.close(); sheet.element.remove(); }};
}
