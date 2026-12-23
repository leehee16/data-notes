import { homeTiles } from '../../home-tiles.js';
import { page, pageHead, card } from '../../design/ui.js';
import {createNotice} from '../../design/notice.js';

function el(tag, text, className) {
  const n = document.createElement(tag);
  if (text != null) n.textContent = text;
  if (className) n.className = className;
  return n;
}

// 메인 홈 맨 위에 고정할 카드를 켜고 끈다. 고정 목록은 hojin-apps home_pins.
export function mountHomeManager(client) {
  let disposed = false;
  const pinned = new Set();
  // 공통 화면 틀 + 제목 줄 + 카드
  const root = page({className:'home-manager'});
  const body = card(null, {className:'home-manager-card'});
  root.append(pageHead('홈 관리').element, body);
  const status = el('p', '', 'home-manager-status');
  status.setAttribute('role', 'status');
  const list = el('ul', null, 'home-manager-list');
  body.append(status, list);
  const notice = createNotice(root), loadNotice = createNotice(root);
  loadNotice.busy('고정 목록을 읽는 중…');

  const rows = homeTiles.map(tile => {
    const item = el('li');
    const toggle = el('button', null, 'button');
    toggle.type = 'button';
    toggle.addEventListener('click', () => flip(tile, toggle));
    item.append(el('span', tile.name), toggle);
    list.append(item);
    return [tile, toggle];
  });
  function paint() {
    for (const [tile, toggle] of rows) {
      const on = pinned.has(tile.key);
      toggle.textContent = on ? '고정됨' : '고정';
      toggle.setAttribute('aria-pressed', String(on));
      toggle.setAttribute('aria-label', `${tile.name} ${on ? '고정 풀기' : '고정하기'}`);
    }
  }
  async function flip(tile, toggle) {
    const on = pinned.has(tile.key);
    if (on) pinned.delete(tile.key); else pinned.add(tile.key);
    paint();
    toggle.disabled = true;
    const request = on
      ? client.from('home_pins').delete().eq('tile_key', tile.key)
      : client.from('home_pins').insert({tile_key: tile.key});
    const {error} = await request;
    if (disposed) return;
    toggle.disabled = false;
    if (error) {
      if (on) pinned.add(tile.key); else pinned.delete(tile.key);
      paint();
      notice.bad(`${tile.name}을(를) 저장하지 못했어요. 다시 눌러 주세요.`);
    } else {
      notice.ok(on ? `${tile.name} 고정을 풀었어요.` : `${tile.name}을(를) 메인 홈 맨 위에 고정했어요.`);
    }
  }
  paint();
  client.from('home_pins').select('tile_key').then(({data, error}) => {
    if (disposed) return;
    loadNotice.clear();
    if (error) { status.textContent = ''; notice.bad('고정 목록을 읽지 못했어요.'); return; }
    for (const row of data) pinned.add(row.tile_key);
    paint();
    status.textContent = '고정한 카드는 메인 홈 맨 위에 크게 보여요.';
  });
  return {element: root, dispose() { disposed = true; }};
}
