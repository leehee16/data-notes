import { homeTiles } from '../../home-tiles.js';
import { button, card, el, empty, page, pageHead } from '../../design/ui.js';
import { createListPager, listPageSize, revealPageTop } from '../../design/list-pager.js';
import {createNotice} from '../../design/notice.js';

// 메인 홈에 고정할 글과 기능 카드를 켜고 끈다. 고정한 글은 home.post_pins, 기능은 home.tile_pins(hojin-apps).
export function mountHomeManager(client) {
  let disposed = false;
  // 공통 화면 틀 + 제목 줄 + 카드
  const root = page({className:'home-manager'});
  root.append(pageHead('홈 관리').element);
  const notice = createNotice(root), loadNotice = createNotice(root);
  loadNotice.busy('불러오는 중…');

  // items: [{key, name}]. 이름과 고정 버튼 한 줄씩, 길면 열 줄마다 넘긴다.
  function pinList(title, {table, column, pinnedText}) {
    const box = card(title, {className:'home-manager-card'}), list = el('ul', null, 'home-manager-list');
    const pinned = new Set();
    let items = [], at = 0;
    const pager = createListPager(list, title + ' 페이지', direction => {
      const fromButton = pager.element.contains(document.activeElement);
      at += direction;
      draw();
      revealPageTop(list, fromButton);
    });
    box.append(list, pager.element);

    function paint(toggle, item) {
      const on = pinned.has(item.key);
      toggle.textContent = on ? '고정됨' : '고정';
      toggle.setAttribute('aria-pressed', String(on));
      toggle.setAttribute('aria-label', `${item.name} ${on ? '고정 풀기' : '고정하기'}`);
    }
    function draw() {
      list.replaceChildren(...items.slice(at * listPageSize, (at + 1) * listPageSize).map(item => {
        const row = el('li'), toggle = button(null, {onClick:() => flip(item, toggle)});
        paint(toggle, item);
        row.append(el('span', item.name), toggle);
        return row;
      }));
      const pages = Math.max(1, Math.ceil(items.length / listPageSize));
      pager.update(at, at + 1 < pages, pages);
    }
    async function flip(item, toggle) {
      const on = pinned.has(item.key);
      if (on) pinned.delete(item.key); else pinned.add(item.key);
      paint(toggle, item);
      toggle.disabled = true;
      const {error} = await (on
        ? client.schema('home').from(table).delete().eq(column, item.key)
        : client.schema('home').from(table).insert({[column]: item.key}));
      if (disposed) return;
      toggle.disabled = false;
      if (error) {
        if (on) pinned.add(item.key); else pinned.delete(item.key);
        paint(toggle, item);
        notice.bad('고정을 저장하지 못했어요. 다시 눌러 주세요.');
      } else {
        notice.ok(on ? '고정을 풀었어요.' : pinnedText);
      }
    }
    return {box, async load(source) {
      const [next, {data, error}] = await Promise.all([source, client.schema('home').from(table).select(column).abortSignal(AbortSignal.timeout(15000))]);
      if (disposed) return;
      if (error) throw error;
      for (const row of data) pinned.add(row[column]);
      // source가 {items, complete}면 부분 실패를 알 수 있다. 불완전한 목록을 정상 목록처럼 보이지 않게 한다.
      const complete = Array.isArray(next) || next.complete !== false;
      items = Array.isArray(next) ? next : next.items;
      draw();
      if (!items.length) list.replaceWith(empty(complete ? '아직 공개한 글이 없어요.' : '글 목록을 불러오지 못했어요.'));
      else if (!complete) notice.bad('글 목록 일부만 불러왔어요. 메뉴를 다시 눌러 주세요.');
    }};
  }

  const posts = pinList('글', {table:'post_pins', column:'slug', pinnedText:'글을 홈 맨 위에 고정했어요.'});
  const tiles = pinList('기능 카드', {table:'tile_pins', column:'tile_key', pinnedText:'기능 카드를 맨 앞에 고정했어요.'});
  root.append(posts.box, tiles.box);

  async function publicPosts() {
    const response = await fetch('/home-manage/posts/', {cache:'no-store', signal:AbortSignal.timeout(15000)});
    if (!response.ok) throw new Error('home posts ' + response.status);
    const {posts, complete} = await response.json();
    return {items:posts.map(({slug, title}) => ({key:slug, name:title})), complete};
  }
  Promise.allSettled([posts.load(publicPosts()), tiles.load(homeTiles)]).then(results => {
    if (disposed) return;
    loadNotice.clear();
    if (results.some(result => result.status === 'rejected')) notice.bad('고정 목록을 불러오지 못했어요. 메뉴를 다시 눌러 주세요.');
  });
  return {element: root, dispose() { disposed = true; }};
}
