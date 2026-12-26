// 데이터 채우기: 산 물건을 하나씩 보며 지금 있는지 없는지를 적는다. 같은 상품인지는 규칙이 못 정한 것만 먼저 묻고, 구분과 상위 프로덕트, 남은 개수, 산 기록 없는 물건 등록은 적고 싶을 때만 적는다.
// 적은 것은 창구가 기록 DB의 schema input에 적고, 보이는 값은 그것과 산 기록, 규칙으로 계산한 결과다.
import {button, card, chips, el, empty, page, pageHead, searchBox} from '../../design/ui.js';
import {createNotice} from '../../design/notice.js';
import {popup} from '../../design/popup.js';
import {PLATFORM_LABEL, money} from '../items/items-logic.js';
import {createApi, reason} from './fill-api.js';
import {APART, DIRECT, GONE, HAVE, KINDS, SAME, applyChange, askWith, byName, connect, decided, found, freeThing, isOpen, isUnder, mark, queue, registered} from './fill-model.js';

const TODO = 'todo';
const NAMES = 60; // 이름 고르기에서 한 번에 보이는 줄. 이름을 적으면 좁혀진다
const day = new Intl.DateTimeFormat('ko-KR', {timeZone:'Asia/Seoul', year:'numeric', month:'long', day:'numeric'});
const dayText = at => at ? day.format(new Date(at)) : '';
const shop = line => PLATFORM_LABEL.get(line.platform) ?? line.platform;

export function mountFill({client, label}) {
  const element = page({className:'fill-page'});
  const notice = createNotice(element);
  const stop = new AbortController();
  const call = createApi(client, stop.signal);
  const head = pageHead(label, {onRefresh:() => void load()});
  const box = card(null, {className:'fill-card'});
  element.append(head.element, box);

  let data = null, tab = TODO, picked = null; // picked: 여러 개 가운데 있는 것만 누르는 중 {product, on}
  const later = []; // '나중에'를 누른 프로덕트. 화면을 떠나면 잊는다
  const tabs = chips([[TODO, '정할 것'], [HAVE, HAVE], [GONE, GONE]].map(([value, text]) => ({value, label:text})), {tabs:true, label:'물건', selected:tab, onChange:value => { tab = value; picked = null; draw(); }});
  const tabRow = el('div', null, 'ui-card-tabs'), body = el('div', null, 'fill-body'), foot = el('div', null, 'fill-foot');
  tabRow.append(tabs.element, head.actions);
  head.actions.prepend(button('등록', {small:true, onClick:() => open({view:'register'})}));

  // ── 읽기 ──
  async function load() {
    head.setBusy(true);
    notice.busy('불러오는 중…');
    try {
      await saving; // 적는 중이면 다 적은 뒤에 읽는다
      take(await call('read'));
      behind = false;
      notice.clear('busy');
    } catch (error) {
      if (!stop.signal.aborted) notice.bad(reason(error, '물건을 불러오지 못했어요. 새로고침을 눌러 주세요.'));
    } finally { head.setBusy(false); }
  }
  function take(state) {
    if (stop.signal.aborted) return;
    data = connect(state);
    if (!tabRow.isConnected) box.replaceChildren(tabRow, body, foot);
    draw(true);
  }

  // ── 적기 ──
  // 차례대로 하나씩 보낸다. 소유와 남은 개수는 화면에 먼저 보이고, 나머지는 다시 계산한 결과가 와야 보인다
  let saving = Promise.resolve(), behind = false;
  const past = []; // 되돌릴 것. {text, change: 적은 앞뒤의 줄(Promise), back: 되돌린 뒤에 같이 할 일}
  function send(op, sent, quick) {
    const done = saving.then(() => call(op, sent));
    saving = done.then(result => {
      if (stop.signal.aborted) return;
      if (result.state) take(result.state); else if (!quick || behind) { applyChange(data, result.change); draw(true); }
    }, async error => {
      if (stop.signal.aborted) return;
      // 화면에 먼저 보인 것이 틀렸을 수 있어서 통째로 다시 읽는다. 뒤에 줄 선 것은 다시 읽은 것에 아직 없으니 저장될 때 옮긴다
      behind = true;
      past.length = 0;
      notice.endUndo();
      try { take(await call('read')); } catch { /* 아래 안내가 다시 누르라고 알린다 */ }
      notice.bad(reason(error, '저장하지 못했어요. 다시 눌러 주세요.'));
    });
    return done.then(result => result.change);
  }
  function remember(text, change) {
    change.catch(() => {});
    past.push({text, change});
    if (past.length > 50) past.shift();
    offerUndo();
  }
  function offerUndo() {
    const last = past.at(-1);
    if (!last) { notice.endUndo(); return; }
    notice.undo(last.text, async () => {
      if (past.at(-1) !== last || waiting) return;
      past.pop();
      let change;
      try { change = await last.change; } catch { return; } // 저장이 안 된 것은 이미 알렸다
      if (await slow('undo', {change}, null)) await last.back?.();
    });
  }
  // 다시 계산해야 하는 것. 끝날 때까지 다른 것을 누르지 못하게 한다
  let waiting = false;
  // 됐으면 true
  async function slow(op, sent, text) {
    if (waiting) return false;
    waiting = true;
    notice.endUndo();
    notice.busy('저장 중…');
    box.inert = sheet.body.inert = true;
    sheet.setBusy(true);
    try {
      const change = send(op, sent, false);
      await change;
      await saving;
      notice.clear('busy');
      if (text) past.push({text, change});
      sheet.close();
      return true;
    } catch { sheet.close(); /* send가 알렸다 */ return false; } finally { waiting = box.inert = sheet.body.inert = false; sheet.setBusy(false); offerUndo(); }
  }
  function setOwnership(product, marks) {
    for (const [thing, value] of marks) mark(thing, value);
    const values = marks.map(([, value]) => value), have = values.filter(value => value === HAVE).length;
    const text = values[0] === null ? '소유를 비웠어요' : have === values.length ? HAVE : have ? `${values.length}개 중 ${have}개 ${HAVE}` : GONE;
    remember(`${product.name}: ${text}`, send('ownership', {marks:marks.map(([thing, value]) => [thing.id, value])}, true));
    picked = null;
    sheet.close();
    draw();
  }
  function setLeft(thing, value) {
    thing.left = value;
    remember(`${thing.product.name}: 남은 개수 ${value ?? '비움'}`, send('remaining', {thing:thing.id, value}, true));
  }

  // ── 조각 ──
  const press = (text, className, onClick) => { const node = el('button', text, className); node.type = 'button'; node.addEventListener('click', onClick); return node; };
  // 한 줄 버튼: 이름과 오른쪽 작은 글. go: 더 들어가는 줄
  function row(text, small, onClick, {go = false} = {}) {
    const node = press(null, 'fill-row', onClick);
    if (go) node.dataset.go = '';
    node.append(el('span', text));
    if (small) node.append(el('small', small));
    return node;
  }
  const fact = (name, value) => { const node = el('div', null, 'fill-fact'); node.append(el('span', name), el('b', value)); return node; };
  const chosen = product => picked?.product === product.id ? picked.on : new Set(product.things.filter(t => t.ownership === HAVE).map(t => t.id));
  const touched = product => picked?.product === product.id;

  // 물건 하나. 여러 개를 샀으면 있는 것만 눌러 고른다
  function unit(product, thing, live) {
    const on = chosen(product).has(thing.id), gone = !on && thing.ownership === GONE && !touched(product);
    const text = thing.bought ? `${thing.bought.toLocaleString('ko-KR')}개 묶음` : on ? HAVE : gone ? GONE : '?';
    const node = live && product.things.length > 1 ? press(text, 'fill-unit', () => {
      const next = new Set(chosen(product));
      if (!next.delete(thing.id)) next.add(thing.id);
      picked = isOpen(product) && !next.size ? null : {product:product.id, on:next};
      redraw();
      element.ownerDocument.querySelector(`.ui-popup[open] [data-thing="${CSS.escape(thing.id)}"], .fill-body [data-thing="${CSS.escape(thing.id)}"]`)?.focus({preventScroll:true});
    }) : el('span', text, 'fill-unit');
    if (node.localName === 'button') node.setAttribute('aria-pressed', String(on));
    if (on) node.dataset.on = ''; else if (gone) node.dataset.gone = '';
    node.dataset.thing = thing.id;
    return node;
  }
  // 산 기록마다 한 줄, 그 옆에 거기서 나온 물건
  function tree(product, live) {
    const node = el('div', null, 'fill-tree');
    const record = (title, small, onClick, things, marked) => {
      const line = el('div', null, 'fill-buy'), name = press(null, 'fill-record', onClick), units = el('div', null, 'fill-units');
      if (marked) line.dataset.registered = '';
      const top = el('span', title);
      name.append(top, el('small', small));
      units.append(...things.map(thing => unit(product, thing, live)));
      line.append(name, units);
      node.append(line);
      return line;
    };
    for (const thing of product.things.filter(t => !t.line)) record('직접 등록', '산 기록 없음', () => open({view:'registered', thing:thing.id}, true), [thing], true);
    for (const line of product.lines) {
      const at = record(dayText(line.at), [shop(line), money(line.amount, line.currency)].filter(Boolean).join(' · '), () => open({view:'line', line:line.id}, true), line.things);
      for (const thing of live ? line.things.filter(t => t.bought) : []) at.append(leftField(thing));
    }
    return node;
  }
  function leftField(thing) {
    const node = el('label', null, 'fill-left'), input = el('input', null, 'control');
    Object.assign(input, {inputMode:'numeric', autocomplete:'off', value:thing.left ?? ''});
    input.addEventListener('input', () => { input.value = input.value.replace(/\D/g, '').slice(0, 6); });
    input.addEventListener('change', () => { const value = input.value === '' ? null : Number(input.value); if (value !== thing.left) setLeft(thing, value); });
    input.addEventListener('keydown', event => { if (event.key === 'Enter' && !event.isComposing) { event.preventDefault(); input.blur(); } });
    node.append(el('span', '남은 개수'), input);
    return node;
  }
  function detail(product, asking) {
    const name = el('h2', product.name, 'fill-name');
    if (asking) return [name, tree(product, false), el('p', '같은 상품?', 'fill-same'), el('h2', asking.name, 'fill-name'), tree(asking, false)];
    const at = el('div', null, 'fill-at');
    const go = (text, value, view) => { const node = press(text + ' ', null, () => open({view, product:product.id}, true)); node.append(el('b', value)); at.append(node); };
    go('구분', product.kind ?? '고르기', 'kind');
    go('상위 프로덕트', product.parent?.name ?? '고르기', 'parent');
    if (product.answers.length) go('같은 상품인지 답한 것', String(product.answers.length), 'answers');
    return [name, at, tree(product, true)];
  }
  // 아래에 늘 보이는 답
  function answers(product, asking) {
    const question = text => el('p', text), two = el('div', null, 'fill-two');
    if (asking) {
      const say = answer => slow('same', {a:product.id, b:asking.id, answer}, `${product.name}: ${answer === SAME ? '같은' : '다른'} 상품`);
      two.append(button(SAME, {onClick:() => say(SAME)}), button(APART, {onClick:() => say(APART)}));
      return [question('두 이름이 같은 상품인가요?'), two];
    }
    const {things} = product, on = chosen(product);
    if (!things.length) return [];
    if (touched(product) && on.size && on.size < things.length) {
      two.append(button(`${things.length}개 중 ${on.size}개 ${HAVE}`, {primary:true, onClick:() => setOwnership(product, things.map(t => [t, on.has(t.id) ? HAVE : GONE]))}));
      return [question(`나머지 ${things.length - on.size}개는 ${GONE}으로 적어요`), two];
    }
    for (const value of [HAVE, GONE]) {
      const now = !touched(product) && things.every(t => t.by === DIRECT && t.ownership === value);
      // 눌린 답을 다시 누르면 비운다
      const node = button((things.length > 1 ? '모두 ' : '') + value, {onClick:() => setOwnership(product, things.map(t => [t, now ? null : value]))});
      node.setAttribute('aria-pressed', String(now));
      two.append(node);
    }
    return [question(things.length === 1 ? '지금 가지고 있나요?' : !isOpen(product) && !touched(product) ? `${things.length}개 중 ${on.size}개 ${HAVE}` : '지금 있는 것만 눌러 주세요'), two];
  }

  // ── 카드 ──
  function draw(keep = false) {
    if (!data) return;
    const todo = queue(data, later), lists = {[HAVE]:decided(data, HAVE), [GONE]:decided(data, GONE)};
    for (const node of tabs.element.children) node.textContent = `${node.dataset.value === TODO ? '정할 것' : node.dataset.value} ${(node.dataset.value === TODO ? todo : lists[node.dataset.value]).length.toLocaleString('ko-KR')}`;
    tabs.set(tab);
    if (tab === TODO) {
      const product = todo[0], asking = product && askWith(data, product);
      body.replaceChildren(...product ? [press('나중에', 'fill-later', () => { const at = later.indexOf(product.id); if (at >= 0) later.splice(at, 1); later.push(product.id); picked = null; draw(); }), ...detail(product, asking)] : [empty('정할 것이 없어요.')]);
      foot.replaceChildren(...product ? answers(product, asking) : []);
    } else {
      foot.replaceChildren();
      body.replaceChildren(...lists[tab].map(product => {
        const all = product.things.length, count = product.things.filter(t => t.ownership === tab).length;
        return row(product.name, [product.kind === KINDS[1] && product.kind, product.things.some(t => !t.line) && '직접 등록', all > 1 && `${all}개 중 ${count}개`].filter(Boolean).join(' · '), () => open({view:'card', product:product.id}), {go:true});
      }));
      if (!lists[tab].length) body.append(empty(`${tab}으로 적은 것이 없어요.`));
    }
    foot.hidden = !foot.childElementCount;
    // 다음 물건은 위에서부터 보이게
    if (!keep && box.getBoundingClientRect().top < 0) box.scrollIntoView({block:'start'});
  }
  const redraw = () => { draw(true); if (sheet.isOpen) paint(); };

  // ── 팝업: 한 창 안에서 들어갔다 뒤로 나온다 ──
  let trail = [];
  const sheet = popup({wide:true, className:'fill-popup', onClose() { trail = []; if (picked) { picked = null; draw(true); } }});
  function open(at, inside = false) {
    if (!inside || !sheet.isOpen) trail = [];
    if (at.view === 'card') picked = null;
    trail.push(at);
    paint();
    sheet.open(sheet.body.querySelector('input[type=search]'));
  }
  function back() { trail.pop(); paint(); sheet.body.scrollTop = 0; }
  function paint() {
    const at = trail.at(-1), {title, nodes, end = []} = VIEWS[at.view](at), {scrollTop} = sheet.body;
    sheet.heading.textContent = title;
    sheet.body.replaceChildren(...nodes);
    sheet.foot.replaceChildren(...trail.length > 1 ? [button('뒤로', {className:'ui-popup-start', onClick:back})] : [], ...end);
    sheet.body.scrollTop = scrollTop;
  }
  const get = id => data.productById.get(id);
  const thingOf = id => data.products.flatMap(p => p.things).find(t => t.id === id);
  const lineOf = id => data.products.flatMap(p => p.lines).find(l => l.id === id);
  const registeredThings = () => data.products.flatMap(p => p.things.filter(t => !t.line));
  async function link(thing, line) {
    const from = thing.id, to = freeThing(line).id;
    tab = HAVE;
    if (!await slow('link', {thing:from, bought:to}, `${line.things[0].product.name}: 산 기록과 이음`)) return;
    const done = past.at(-1), moved = movePhotos(from, to);
    done.back = async () => movePhotos(to, from, await moved);
  }
  // 산 기록과 이으면 물건의 번호가 바뀐다. 사진은 번호로 붙어 있어서 같이 옮긴다. 옮긴 이미지 번호들을 돌려준다
  async function movePhotos(from, to, only) {
    if (only && !only.length) return [];
    const change = client.from('thing_images').update({thing_id:to}).eq('thing_id', from);
    const {data, error} = await (only ? change.in('image_id', only) : change).select('image_id');
    if (error && !stop.signal.aborted) notice.bad('이 물건의 사진은 옮기지 못했어요.');
    return (data ?? []).map(row => row.image_id);
  }

  // 이름으로 찾아 고르기. rows(적은 글) → 줄들
  function finder(subject, at, rows) {
    const input = searchBox(subject), list = el('div');
    if (at.view === 'register') { input.placeholder = '이름'; input.setAttribute('aria-label', '이름'); }
    input.value = at.typed ?? '';
    const fill = () => { const all = rows(input.value.trim()); list.replaceChildren(...all.slice(0, NAMES), ...all.length > NAMES ? [empty('이름을 적으면 좁혀져요.')] : all.length ? [] : [empty('찾는 이름이 없어요.')]); };
    input.addEventListener('input', () => { at.typed = input.value; fill(); });
    input.addEventListener('keydown', event => { if (event.key === 'Enter') event.preventDefault(); });
    fill();
    return [input, list];
  }
  const VIEWS = {
    card({product:id}) {
      const product = get(id);
      if (!product) return {title:'고치기', nodes:[empty('그사이 기록이 바뀌었어요. 닫고 다시 골라 주세요.')]};
      const bottom = el('div', null, 'fill-foot');
      bottom.append(...answers(product));
      return {title:'고치기', nodes:detail(product), end:[bottom]};
    },
    line({line:id}) {
      const line = lineOf(id), more = el('div');
      call('line', {id}).then(found => {
        more.replaceChildren(...[found.option && fact('옵션', found.option), found.seller && fact('판매자', found.seller), ...found.others.map(x => fact('같이 산 것', [x.name, money(x.amount, line.currency)].filter(Boolean).join(' '))),
          ...found.payments.map(x => fact('결제', [x.method, money(x.amount, x.currency), x.status === '취소' && x.status].filter(Boolean).join(' '))), found.delivered_at && fact('도착', dayText(found.delivered_at))].filter(Boolean));
      }).catch(() => { if (more.isConnected) more.replaceChildren(empty('결제와 도착한 날은 불러오지 못했어요.')); });
      const nodes = [fact('주문한 날', dayText(line.at)), fact('주문한 곳', shop(line)), ...line.amount === null ? [] : [fact('이 상품', money(line.amount, line.currency))], more];
      if (line.things.length && registeredThings().length) nodes.push(row('등록해 둔 물건과 잇기', '', () => open({view:'mine', line:id}, true), {go:true}));
      const list = el('div'); list.append(...nodes);
      return {title:'산 기록', nodes:[list]};
    },
    mine({line:id}) {
      const list = el('div');
      list.append(...registeredThings().map(thing => row(thing.product.name, thing.ownership ?? '아직 안 정함', () => link(thing, lineOf(id)))));
      return {title:'등록해 둔 물건 고르기', nodes:[list]};
    },
    registered({thing:id}) {
      const thing = thingOf(id), {product} = thing, list = el('div'), nodes = [];
      if (registered(product.id)) {
        const name = el('input', null, 'control'), node = el('div', null, 'ui-form-row fill-rename');
        name.value = product.name;
        name.setAttribute('aria-label', '이름');
        const save = () => { const next = name.value.trim(); if (!next) name.focus(); else if (next !== product.name) void slow('rename', {product:product.id, name:next}, `${next}: 이름을 고쳤어요`); };
        name.addEventListener('keydown', event => { if (event.key === 'Enter' && !event.isComposing) { event.preventDefault(); save(); } });
        node.append(name, button('저장', {onClick:save}));
        nodes.push(node);
      }
      list.append(row('산 기록 고르기', '나중에 산 기록이 들어왔을 때', () => open({view:'bought', thing:id}, true), {go:true}), row('등록 지우기', '', () => slow('unregister', {thing:id}, `${product.name}: 등록을 지웠어요`)));
      return {title:'직접 등록', nodes:[...nodes, list]};
    },
    bought(at) {
      const lines = data.products.flatMap(p => p.lines.filter(l => l.things.length).map(l => ({name:p.name, l}))).sort((a, b) => Date.parse(b.l.at) - Date.parse(a.l.at));
      return {title:'산 기록 고르기', nodes:finder('산 기록', at, typed => lines.filter(x => found(x.name, typed)).map(x => row(x.name, dayText(x.l.at), () => link(thingOf(at.thing), x.l))))};
    },
    kind({product:id}) {
      const product = get(id), list = el('div'), mine = product.kind_by === DIRECT;
      const pick = (kind, text) => slow('product', {product:id, kind}, `${product.name}: ${text}`);
      list.append(...KINDS.map(kind => row(kind, product.kind === kind ? (mine ? '직접 고름' : '규칙이 정함') : '', () => pick(kind, kind))));
      if (mine) list.append(row('비우기', '규칙이 정한 값으로', () => pick(null, '구분을 비웠어요')));
      return {title:'구분 고르기', nodes:[list]};
    },
    parent(at) {
      const product = get(at.product), pick = (parent, text) => slow('product', {product:product.id, parent}, `${product.name}: ${text}`);
      const others = data.products.filter(p => !isUnder(p, product)).sort(byName);
      return {title:'상위 프로덕트 고르기', nodes:finder('프로덕트', at, typed => [...product.parent && !typed ? [row('비우기', product.parent.name, () => pick(null, '상위 프로덕트를 비웠어요'))] : [],
        ...others.filter(p => found(p.name, typed)).map(p => row(p.name, p === product.parent ? '고름' : '', () => pick(p.id, `상위는 ${p.name}`)))])};
    },
    answers({product:id}) {
      const product = get(id), list = el('div');
      list.append(...product.answers.map(({a, b, answer, name_a, name_b}) => {
        const node = row(name_a, `${answer} · 지우기`, () => slow('same', {a, b, answer:null}, `${product.name}: 같은 상품인지 답을 지웠어요`));
        node.firstChild.append(el('br'), name_b);
        return node;
      }));
      return {title:'같은 상품인지 답한 것', nodes:[list]};
    },
    register(at) {
      const names = [...data.products].sort(byName), done = name => { tab = HAVE; return `${name}: 등록했어요`; };
      return {title:'물건 등록', nodes:finder('이름', at, typed => {
        const rows = names.filter(p => found(p.name, typed));
        return [...typed && !rows.some(p => p.name === typed) ? [row(typed, '새 프로덕트로 등록', () => slow('register', {name:typed}, done(typed)))] : [],
          ...rows.map(p => row(p.name, p.things.length ? `물건 ${p.things.length}개` : '', () => slow('register', {product:p.id}, done(p.name))))];
      })};
    },
  };

  void load();
  return {element, dispose() { stop.abort(); notice.endUndo(); sheet.close(); sheet.element.remove(); }};
}
