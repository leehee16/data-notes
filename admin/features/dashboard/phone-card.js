// 대시보드 카드 '아이폰 알림': 휴대폰 단축어가 보낸 최근 24시간의 알림을 새것부터 쌓는다. 누르면 사라지고 아래 것이 당겨진다.
// 알림은 hojin-dw의 함수 iphone-notifications가 읽어 주고, 누른 것은 blog.inbox_views에 kind 'iphone'으로 적는다
// (누른 지 하루가 지난 줄은 예약 작업이 비운다). 알림 원본은 그대로다. 주인의 로그인에만 올린다(view.js).
// 보일 때마다 새로 읽되, 마지막 목록을 기억해 두었다가 먼저 그린다.
import {button, el, empty} from '../../design/ui.js';
import {createNotice} from '../../design/notice.js';
import {readFunction} from '../../shared/warehouse.js';
import {arrivedText} from '../../shared/inbox/inbox-logic.js';
import {unpressed} from './phone-logic.js';

// 대시보드를 떠났다 돌아와도 남는다. 로그아웃하거나 계정이 바뀌면 페이지가 새로 열려 사라진다.
let kept = null;
const pressed = new Set(); // 이 탭에서 누른 것. 적는 중에 읽은 답에 남아 있어도 다시 그리지 않는다

export function createPhoneCard({client}) {
  const element = el('section', null, 'workspace-section phone-card');
  const title = el('h2', '아이폰 알림');
  title.id = 'phone-title';
  element.setAttribute('aria-labelledby', title.id);
  const rows = el('ol'), none = empty('새 알림이 없어요.'), again = button('다시 읽기', {small:true, onClick:() => void load()});
  element.append(title, rows, none, again);
  none.hidden = again.hidden = true;
  const notice = createNotice(element);
  const stop = new AbortController();
  const signal = () => AbortSignal.any([stop.signal, AbortSignal.timeout(10000)]);
  const nodes = new Map(); // 알림 번호 → 줄
  let list = kept, turn = 0, failed = false;

  function row(one) {
    const node = el('li'), press = el('button', null, 'phone-row');
    press.type = 'button';
    press.append(el('small'));
    if (one.title) press.append(el('b', one.title));
    if (one.subtitle) press.append(el('span', one.subtitle));
    if (one.body) press.append(el('span', one.body));
    press.addEventListener('click', () => void remove(one, node));
    node.append(press);
    return node;
  }
  // 있는 줄은 그대로 두고 빠진 것은 빼고 새것만 끼운다. 사라지는 중인 줄은 건드리지 않는다
  function draw() {
    if (!list) return;
    const ids = new Set(list.map(one => one.id));
    for (const [id, node] of nodes) if (!ids.has(id)) { node.remove(); nodes.delete(id); }
    let next = rows.firstElementChild;
    for (const one of list) {
      let node = nodes.get(one.id);
      if (!node) nodes.set(one.id, node = row(one));
      while (next?.dataset.leaving !== undefined) next = next.nextElementSibling;
      if (node === next) next = next.nextElementSibling;
      else rows.insertBefore(node, next);
      node.querySelector('small').textContent = [one.app, arrivedText(one.at)].filter(Boolean).join(' · '); // '오늘'과 '어제'는 그릴 때마다
    }
    showEmpty();
  }
  const showEmpty = () => { none.hidden = !list || list.length > 0 || rows.childElementCount > 0; };

  // 옆으로 흐려진 뒤 높이가 줄어 아래 줄이 당겨진다
  function leave(node) {
    node.dataset.leaving = '';
    node.inert = true;
    const gone = () => { node.remove(); showEmpty(); };
    if (!node.animate || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) { gone(); return; }
    const height = node.offsetHeight + 'px';
    node.animate([
      {height, opacity:1, transform:'translateX(0)'},
      {height, opacity:0, transform:'translateX(30%)', offset:.45},
      {height:'0px', opacity:0, transform:'translateX(30%)'},
    ], {duration:320, easing:'ease-out', fill:'forwards'}).finished.then(gone, gone);
  }

  // 화면에서 먼저 없애고 적는다. 못 적으면 제자리로 돌아온다
  async function remove(one, node) {
    if (pressed.has(one.id)) return;
    pressed.add(one.id);
    const focused = node.contains(document.activeElement);
    const next = node.nextElementSibling ?? node.previousElementSibling;
    list = kept = list.filter(other => other.id !== one.id);
    nodes.delete(one.id);
    notice.clear('bad');
    leave(node);
    if (focused) next?.querySelector('button')?.focus({preventScroll:true});
    const {error} = await client.schema('blog').from('inbox_views')
      .upsert({kind:'iphone', item_id:one.id}, {onConflict:'kind,item_id', ignoreDuplicates:true})
      .abortSignal(signal()).then(value => value, error => ({error}));
    if (!error) return;
    pressed.delete(one.id);
    if (stop.signal.aborted) { kept = null; return; }
    list = kept = unpressed([...list, one], [], pressed);
    draw();
    notice.bad('읽음으로 적지 못했어요. 다시 눌러 주세요.');
  }

  async function load() {
    const token = ++turn, limit = signal();
    again.hidden = true;
    try {
      // 두 DB를 동시에 읽는다
      const [{notifications}, views] = await Promise.all([
        readFunction(client, 'iphone-notifications', {signal:() => limit}),
        client.schema('blog').from('inbox_views').select('item_id').eq('kind', 'iphone').abortSignal(limit),
      ]);
      if (views.error) throw views.error;
      if (token !== turn || stop.signal.aborted) return;
      list = kept = unpressed(notifications, views.data, pressed);
      if (failed) { failed = false; notice.clear(); }
      draw();
    } catch {
      if (token !== turn || stop.signal.aborted) return;
      failed = true;
      notice.bad('알림을 불러오지 못했어요. 다시 읽기를 눌러 주세요.');
      again.hidden = false;
    }
  }

  // 다른 탭에 갔다 오면 새로 읽는다
  document.addEventListener('visibilitychange', () => { if (!document.hidden && element.isConnected) void load(); }, {signal:stop.signal});
  draw();
  void load();
  return {element, load, dispose() { stop.abort(); }};
}
