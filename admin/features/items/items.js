import {CONSUMABLE, KINDS, LASTING, NOT_THING, OWNERSHIP, SORTS, connect, groupByProduct, kstDay, lineFacts, lineLabel, linesOf, matches, platformChoices, productFacts, productTab, sortByTime, thingFacts, thingTab} from './items-logic.js';
import {page, pageHead, card as uiCard, chips, controls, filter, searchBox, sorter, status as uiStatus} from '../../design/ui.js';
import {createNotice} from '../../design/notice.js';
import {createApi} from '../fill/fill-api.js';
import {popup} from '../../design/popup.js';
import {createImages, filePick, imageProblem, imagesIn} from '../../images.js';

// 물건 화면: 물건을 보고, 소유와 구분을 정한다. 읽기는 기록 DB의 창구 things, 적기는 데이터 채우기 화면과 같은 창구를 쓴다.
const DW_URL = 'https://fdlkifewgzkaadplfxmp.supabase.co/functions/v1/things';
const SHOW = 40;
const UNDO_MS = 5000;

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
// 한 줄로 붙은 세 칸. 누른 칸(또는 primary)만 채운다. choices: [[값, 글, 설명]]
const DECIDE = [
  ['have', '소유', '지금 가지고 있어요.'],
  ['gone', '소유하지 않음', '샀지만 지금은 없어요(선물·버림·다 씀 등).'],
  ['ignored', '인식하지 않음', '이 제품은 물건으로 치지 않아요(배달 음식·서비스 등).'],
];
const DECIDE_KIND = [
  [LASTING, '남는 물건', '산 뒤에 남아요. 물건이 되어 소유를 정할 수 있어요.'],
  [CONSUMABLE, '소모품', '쓰면 없어져요. 이 목록에는 안 나와요.'],
  [NOT_THING, '물건 아님', '물건으로 치지 않아요(예약·구독·서비스 등).'],
];
function decideGroup(choices, {label, current = null, primary = null, onPick}) {
  const group = el('div', null, 'items-decide');
  group.setAttribute('role', 'group');
  group.setAttribute('aria-label', label);
  for (const [value, text, title] of choices) {
    const b = button(text, 'items-decide-btn');
    b.dataset.value = value;
    b.title = title;
    if (current) b.setAttribute('aria-pressed', String(value === current));
    if (value === primary) b.dataset.primary = '';
    b.onclick = () => { if (value !== current) onPick(value); };
    group.append(b);
  }
  return group;
}

export function mountItems(client, owner) {
  const controller = new AbortController();
  const signal = controller.signal;
  let tab = 'pending', query = '', platform = 'all', sort = 'newest', shown = SHOW;
  let products = [], things = [];
  const apart = new Set(); // '한 개씩 보기'를 누른 제품

  const root = page({className:'items-view'});
  const head = pageHead('물건');
  const TAB_KEYS = ['pending', 'have', 'gone', 'ignored'];
  const tabs = chips(TAB_KEYS.map(value => ({value, label:value})), {selected:tab, label:'물건 분류', tabs:true, onChange:value => { tab = value; shown = SHOW; render(); }});
  tabs.element.classList.add('items-tabs');
  tabs.element.hidden = true; // 첫 목록을 읽기 전에는 숫자가 없어서 숨긴다
  const search = searchBox('물건');
  const picks = filter({onReset:() => { platform = 'all'; shown = SHOW; render(); }});
  const sortPick = sorter(SORTS, {value:sort});
  const tools = controls(search, picks.element, sortPick.element);
  function drawFilter() {
    picks.set([{label:'출처', active:platform !== 'all', onPick:value => { platform = value; shown = SHOW; render(); },
      options:[['all', '전체'], ...platformChoices(products.flatMap(p => p.lines))].map(([value, label]) => ({value, label, pressed:value === platform}))}]);
  }
  const status = uiStatus().element;
  const notice = createNotice(root), loadNotice = createNotice(root);
  status.classList.add('items-status');
  const list = el('div', null, 'items-list');
  const more = button('더 보기', 'button items-more');
  const body = uiCard(null, {className:'items-body'});
  tools.classList.add('ui-card-top');
  body.append(tools, tabs.element, status, list, more);
  root.append(head.element, body);

  const readList = createApi(client, signal, DW_URL), save = createApi(client, signal);

  async function read() {
    const data = connect(await readList('list'));
    if (signal.aborted) return;
    // 읽는 사이에 누른 것이 있으면 저장이 끝난 뒤 다시 읽는다.
    if (waiting) { stale = true; return; }
    ({products, things} = data);
    stale = false;
    render();
  }
  // 사진: 물건 번호 → 이미지들(먼저 붙인 것부터). 파일과 표는 글과 같이 쓴다(admin/images.js).
  const images = createImages(client, owner), photos = new Map(), PHOTO_PAGE = 1000;
  const photosOf = thing => photos.get(thing.id) ?? [];
  async function readPhotos() {
    const all = [];
    for (;;) {
      const {data, error} = await client.from('thing_images').select('thing_id,added_at,images(id,file_path,small_path,file_type,width,height)')
        .order('added_at').order('image_id').range(all.length, all.length + PHOTO_PAGE - 1).abortSignal(signal);
      if (error) throw error;
      all.push(...data);
      if (data.length < PHOTO_PAGE) break;
    }
    photos.clear();
    images.remember(all.map(row => row.images));
    for (const {thing_id:id, added_at, images:image} of all) photos.set(id, [...photos.get(id) ?? [], {...image, added_at}]);
  }
  const photoNode = image => { const node = el('img'); node.dataset.image = image.id; node.alt = ''; return node; };

  async function load() {
    loadNotice.busy('불러오는 중…');
    try {
      const shots = readPhotos().then(() => true, () => false);
      await read();
      if (signal.aborted) return;
      loadNotice.clear();
      if (await shots) render(); else if (!signal.aborted) loadNotice.bad('사진을 불러오지 못했어요. 새로고침해 주세요.');
    } catch {
      if (!signal.aborted) loadNotice.bad('물건 목록을 불러오지 못했어요. 새로고침해 주세요.');
    }
  }

  // 누른 것은 화면에 바로 보이고, 저장은 차례대로 뒤에서. 실패하면 되돌리고 알린다.
  let queue = Promise.resolve(), waiting = 0, stale = false;
  function enqueue({revert, send, failText, reload = false}) {
    waiting++;
    render();
    queue = queue.then(async () => {
      try {
        await send();
        if (reload) stale = true;
      } catch {
        if (signal.aborted) return;
        revert();
        stale = true; // 그사이 기록이 바뀌어서 실패했을 수도 있다
        endUndo();
        notice.bad(failText);
        render();
      } finally {
        waiting--;
        if (!waiting && stale && !signal.aborted) read().catch(() => {});
      }
    });
  }
  let undoTimer;
  function endUndo() { clearTimeout(undoTimer); notice.endUndo(); }
  function offerUndo(text, run) {
    endUndo();
    notice.undo(text, () => { endUndo(); run(); });
    undoTimer = setTimeout(endUndo, UNDO_MS);
  }

  const nameOf = thing => thing.product?.name ?? thing.lines[0]?.name ?? '이름 없음';
  function setOwnership(group, pick) {
    const ownership = OWNERSHIP[pick], name = nameOf(group[0]);
    const before = group.map(t => [t, t.ownership, t.marked_at]);
    const marked = new Date().toISOString();
    for (const t of group) { t.ownership = ownership; t.marked_at = marked; }
    endUndo();
    notice.ok(`${name}: ${pick === 'have' ? '소유로' : '소유하지 않음으로'} 옮겼어요.`);
    enqueue({
      revert() { for (const [t, was, at] of before) { t.ownership = was; t.marked_at = at; } },
      send:() => save('ownership', {marks:group.map(t => [t.id, ownership])}),
      failText:`${name}: 저장하지 못해 되돌렸어요. 다시 눌러 주세요.`,
    });
  }
  // 구분은 제품에 정한다. 남는 물건이 아니게 되면 그 제품의 물건이 모두 목록에서 빠지므로 되돌리기를 띄운다. 적은 소유는 남아 있어서 되돌리면 같이 돌아온다.
  const KIND_DONE = {[LASTING]:'남는 물건으로 정했어요.', [CONSUMABLE]:'소모품으로 정해 목록에서 뺐어요.', [NOT_THING]:'인식하지 않음으로 옮겼어요.'};
  function saveKind(product, kind, send) {
    const before = product.kind;
    product.kind = kind;
    enqueue({
      revert() { product.kind = before; },
      send,
      failText:`${product.name}: 저장하지 못해 되돌렸어요. 다시 눌러 주세요.`,
      reload:true,
    });
  }
  function setKind(product, kind) {
    const before = product.kind;
    let change;
    saveKind(product, kind, async () => { ({change} = await save('product', {product:product.id, kind})); });
    const text = `${product.name}: ${KIND_DONE[kind]}`;
    if (kind === LASTING) { endUndo(); notice.ok(text); }
    // 되돌리는 사이에 목록을 다시 읽었을 수 있어서 지금 있는 제품을 찾는다. 저장은 차례대로라 change는 그때 이미 와 있다.
    else offerUndo(text, () => saveKind(products.find(p => p.id === product.id) ?? product, before, () => save('undo', {change})));
  }

  function renderTabs() {
    const count = {pending:0, have:0, gone:0, ignored:0};
    for (const key of [...things.map(thingTab), ...products.map(productTab)]) if (key) count[key]++;
    const labels = {pending:`후보 ${count.pending}`, have:`소유 ${count.have}`, gone:`소유하지 않음 ${count.gone}`, ignored:`인식하지 않음 ${count.ignored}`};
    // 칩은 그대로 두고 숫자만 바꾼다(누른 칩의 포커스가 남게).
    for (const node of tabs.element.children) node.textContent = labels[node.dataset.value];
    tabs.set(tab);
    tabs.element.hidden = false;
  }

  // 카드 머리: 이름, (다르면) 산 기록의 상품명 한 줄.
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
  const WIDE = new Set(['상품명', '옵션']);
  const cell = ([k, v], wide = false) => {
    const node = el('div', null, wide ? 'items-fact items-fact-wide' : 'items-fact');
    node.append(el('dt', k), el('dd', String(v)));
    return node;
  };
  function facts(pairs) {
    const cells = pairs.filter(([, v]) => v != null && String(v).trim() !== '').map(pair => cell(pair));
    if (!cells.length) return [];
    const dl = el('dl', null, 'items-facts');
    dl.append(...cells);
    return [dl];
  }
  // 출처 칩: 산 기록마다 하나. 누르면 그 줄의 내용이 아래에 펼쳐진다(다시 누르면 접힘).
  function sourceBlock(lines) {
    if (!lines.length) return [];
    const wrap = el('div', null, 'items-from');
    const chipsRow = el('div', null, 'items-from-chips');
    const panel = el('dl', null, 'items-from-detail');
    panel.hidden = true;
    let open = null;
    for (const line of lines) {
      const day = kstDay(line.ordered_at);
      const chip = button(day ? `${lineLabel(line)} · ${day}` : lineLabel(line), 'items-from-chip');
      chip.setAttribute('aria-expanded', 'false');
      chip.onclick = () => {
        for (const c of chipsRow.children) c.setAttribute('aria-expanded', 'false');
        if (open === line.id) { open = null; panel.hidden = true; return; }
        open = line.id;
        chip.setAttribute('aria-expanded', 'true');
        panel.replaceChildren(...lineFacts(line).filter(([k]) => k !== '받은 곳').map(pair => cell(pair, WIDE.has(pair[0]))));
        panel.hidden = false;
      };
      chipsRow.append(chip);
    }
    wrap.append(chipsRow, panel);
    return [wrap];
  }

  function openDialog(label, className, ...nodes) {
    const dialog = el('dialog', null, ('items-dialog ' + className).trim());
    dialog.setAttribute('aria-label', label);
    const close = () => { dialog.close(); dialog.remove(); };
    dialog.onclose = () => dialog.remove();
    dialog.onclick = event => { if (event.target === dialog) close(); };
    dialog.append(...nodes);
    root.append(dialog);
    dialog.showModal();
    return close;
  }
  const dialogOpen = () => root.querySelector('.items-dialog[open]');

  // 사진 칸: 붙인 사진과 새로 넣는 칸. 사진을 누르면 크게 보인다. 넣고 빼면 바로 저장된다.
  function photoSection(thing) {
    const section = el('section', null, 'items-photos'), list = el('div', null, 'image-list');
    section.append(el('h3', '사진'), list);
    const adder = filePick('사진 넣기', put);
    const name = nameOf(thing);
    let busy = false;
    async function put(files) {
      if (busy) return;
      busy = list.inert = true;
      endUndo();
      // 한 장씩 저장하고 보인다. 하나가 안 되면 앞의 것은 남는다.
      try {
        for (const [i, file] of files.entries()) {
          adder.lastChild.textContent = files.length > 1 ? `올리는 중 ${i + 1}/${files.length}` : '올리는 중…';
          await save(await images.add(file), true);
        }
        notice.ok('사진을 넣었어요.');
      } catch (error) { if (!signal.aborted) notice.bad(imageProblem(error)); }
      adder.lastChild.textContent = '사진 넣기';
      busy = list.inert = false;
    }
    // 되돌릴 때는 전에 붙인 때를 그대로 적어 차례가 안 바뀐다.
    async function save(image, on) {
      const table = client.from('thing_images'), at = image.added_at ?? new Date().toISOString();
      const {error} = await (on ? table.insert({thing_id:thing.id, image_id:image.id, added_at:at}) : table.delete().eq('thing_id', thing.id).eq('image_id', image.id));
      if (error) throw error;
      const rest = photosOf(thing).filter(other => other.id !== image.id);
      photos.set(thing.id, on ? [...rest, {...image, added_at:at}].sort((a, b) => Date.parse(a.added_at) - Date.parse(b.added_at)) : rest);
      if (signal.aborted) return;
      draw();
      render();
    }
    function enlarge(image) {
      const box = popup({title:name, wide:true, className:'items-photo-popup', onClose:() => box.element.remove()});
      box.body.append(photoNode(image));
      box.foot.append(button('사진 빼기', 'button ui-popup-start'));
      box.foot.firstChild.onclick = async () => {
        box.setBusy(true);
        try { await save(image, false); } catch { box.setBusy(false); notice.bad('사진을 빼지 못했어요. 다시 눌러 주세요.'); return; }
        box.close();
        offerUndo(`${name}: 사진을 뺐어요.`, () => save(image, true).catch(() => notice.bad('사진을 되돌리지 못했어요. 다시 넣어 주세요.')));
      };
      box.open();
      void images.show(box.body);
    }
    function draw() {
      list.replaceChildren(...photosOf(thing).map((image, i) => {
        const node = button(null, 'image-pick');
        node.setAttribute('aria-label', `사진 ${i + 1} 크게 보기`);
        node.append(photoNode(image));
        node.onclick = () => enlarge(image);
        return node;
      }), adder);
      void images.show(list, {small:true});
    }
    draw();
    return {section, put};
  }

  // 상세: 사진과 정보 칸, 산 기록 전부. 고치기는 여기서도 연다.
  function openDetail(thing) {
    if (dialogOpen()) return;
    const name = nameOf(thing);
    const top = el('div', null, 'items-dialog-head');
    top.append(...cardHead(name, thing.lines[0]?.name));
    const inner = el('div', null, 'items-detail-body');
    const shots = photoSection(thing);
    inner.append(shots.section, ...facts([...thingFacts([thing]), ['소유 표시한 날', kstDay(thing.marked_at)]]));
    if (thing.lines.length) {
      const section = el('section', null, 'items-detail-section');
      section.append(el('h3', `출처 ${thing.lines.length}`), ...thing.lines.map(line => {
        const box = el('div', null, 'items-detail-source'), dl = el('dl', null, 'items-from-detail');
        dl.append(...lineFacts(line).map(pair => cell(pair, WIDE.has(pair[0]) || pair[0] === '받은 곳')));
        box.append(dl);
        return box;
      }));
      inner.append(section);
    }
    const foot = el('div', null, 'items-actions items-dialog-foot');
    if (thing.product) {
      const edit = button('고치기');
      edit.onclick = () => { close(); openEditor(thing.product); };
      foot.append(edit);
    }
    const done = button('닫기');
    done.onclick = () => close();
    foot.append(done);
    const close = openDialog('상세', 'items-detail', top, inner, foot);
    dialogOpen().dataset.notice = ''; // 되돌리기 같은 안내가 이 창 위에 뜨게
    dialogOpen().addEventListener('paste', event => {
      const files = imagesIn(event.clipboardData);
      if (files.length) { event.preventDefault(); void shots.put(files); }
    });
  }

  // 고치기: 이 제품의 종류.
  function openEditor(product) {
    if (dialogOpen()) return;
    const form = el('form', null, 'items-edit');
    const kind = el('select', null, 'control');
    for (const value of KINDS) {
      const option = el('option', value);
      option.value = value;
      option.selected = value === product.kind;
      kind.append(option);
    }
    const label = el('label', null, 'field items-field');
    label.append('종류', kind);
    const save = button('저장', 'button items-accept');
    save.type = 'submit';
    const cancel = button('취소');
    cancel.onclick = () => close();
    const row = el('div', null, 'items-actions');
    row.append(save, cancel);
    form.append(label, row);
    form.onsubmit = event => {
      event.preventDefault();
      close();
      if (kind.value !== product.kind) setKind(product, kind.value);
    };
    const top = el('div', null, 'items-dialog-head');
    top.append(el('h2', product.name));
    const close = openDialog('고치기', '', top, form);
    kind.focus();
  }

  // 물건 카드: 물건 하나, 또는 후보에서는 같은 제품 묶음.
  function thingCard(group) {
    const card = el('article', null, 'items-card');
    const info = el('div', null, 'items-card-info');
    const [thing] = group, lines = linesOf(group);
    const top = cardHead(nameOf(thing), lines[0]?.name);
    if (group.length === 1) {
      // 이름을 누르면 상세가 열린다.
      const title = button(top[0].textContent, 'items-card-title');
      title.onclick = () => openDetail(thing);
      top[0].replaceChildren(title);
    }
    const [shot] = group.length === 1 ? photosOf(thing) : [];
    if (shot) {
      const open = button(null, 'image-pick items-shot');
      open.setAttribute('aria-label', `${nameOf(thing)} 사진`);
      open.append(photoNode(shot));
      open.onclick = () => openDetail(thing);
      info.append(open);
    }
    info.append(...top, ...facts(thingFacts(group)), ...sourceBlock(lines));
    const now = thingTab(thing);
    const decide = decideGroup(thing.product ? DECIDE : DECIDE.slice(0, 2), {label:'소유 여부', current:now === 'pending' ? null : now, primary:now === 'pending' ? 'have' : null,
      onPick:pick => pick === 'ignored' ? setKind(thing.product, NOT_THING) : setOwnership(group, pick)});
    const actions = el('div', null, 'items-actions items-quiet');
    if (group.length > 1) {
      const split = button('한 개씩 보기');
      split.onclick = () => { apart.add(thing.product.id); render(); };
      actions.append(split);
    } else {
      const detail = button('상세');
      detail.onclick = () => openDetail(thing);
      actions.append(detail);
    }
    if (thing.product) {
      const edit = button('고치기');
      edit.onclick = () => openEditor(thing.product);
      actions.append(edit);
    }
    card.append(info, decide, actions);
    return card;
  }
  // 제품 카드: 구분을 아직 모르거나 물건이 아닌 제품. 구분을 바로 고른다.
  function productCard(product) {
    const card = el('article', null, 'items-card');
    const info = el('div', null, 'items-card-info');
    info.append(...cardHead(product.name, product.lines[0]?.name), ...facts(productFacts(product, things.filter(t => t.product === product))), ...sourceBlock(product.lines));
    card.append(info, decideGroup(DECIDE_KIND, {label:'종류', current:product.kind, onPick:kind => setKind(product, kind)}));
    return card;
  }

  const EMPTY = {pending:'확인할 후보가 없어요.', have:'소유한 물건이 없어요. 후보에서 소유를 누르면 여기에 모여요.', gone:'소유하지 않은 물건이 없어요.', ignored:'인식하지 않음으로 둔 것이 없어요.'};
  function render() {
    drawFilter();
    renderTabs();
    const here = things.filter(t => thingTab(t) === tab);
    const groups = tab === 'pending' ? groupByProduct(here).flatMap(g => apart.has(g[0].product?.id) ? g.map(t => [t]) : [g]) : here.map(t => [t]);
    const entries = [
      ...groups.map(group => ({name:nameOf(group[0]), lines:linesOf(group), draw:() => thingCard(group)})),
      ...products.filter(p => productTab(p) === tab).map(product => ({name:product.name, lines:product.lines, draw:() => productCard(product)})),
    ];
    const hits = sortByTime(entries.filter(e => matches(e.name, e.lines, query, platform)), e => e.lines[0]?.ordered_at, sort);
    more.hidden = hits.length <= shown;
    list.replaceChildren(...(hits.length ? hits.slice(0, shown).map(e => e.draw())
      : [el('p', query || platform !== 'all' ? '찾는 물건이 없어요.' : EMPTY[tab], 'workspace-empty')]));
    void images.show(list, {small:true});
  }

  let timer;
  search.oninput = () => { clearTimeout(timer); timer = setTimeout(() => { query = search.value; shown = SHOW; render(); }, 200); };
  sortPick.select.onchange = () => { sort = sortPick.select.value; shown = SHOW; render(); };
  drawFilter();
  more.hidden = true;
  more.onclick = () => { shown += SHOW; render(); };
  void load();
  return {element: root, dispose() { clearTimeout(timer); endUndo(); controller.abort(); }};
}
