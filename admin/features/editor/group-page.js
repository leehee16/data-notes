// 묶음 하나의 페이지: [← 묶음 · ⋯] / 이름 / 편수 / 번호가 붙은 글 줄. 데이터는 post-groups.js가 넣어 준다.
import { button, el, iconButton } from '../../design/ui.js';
import { cardDay } from '../../design/card-day.js';
import { cardOf } from '../../shared/post/post-summary.js';

// onBack(): 묶음 목록으로. onMore(): ⋯(고치기, 휴지통으로). onOpen(글 id): 읽기로 연다
export function mountGroupPage({moreShape, onBack, onMore, onOpen}) {
  const element = el('div', null, 'group-page');
  element.hidden = true;
  const top = el('div', null, 'reader-top'), back = button('← 묶음', {onClick:onBack});
  const more = iconButton('묶음 더 보기', moreShape, {className:'ui-row-action', hint:'더 보기', onClick:onMore});
  more.setAttribute('aria-haspopup', 'dialog');
  top.append(back, more);
  const title = el('h2', '', 'group-title'), count = el('p', '', 'draft-count');
  title.tabIndex = -1;
  const empty = el('p', '아직 든 글이 없어요.', 'ui-empty'), list = el('ol', null, 'group-lines');
  element.append(top, title, count, empty, list);

  function line(post, index) {
    const row = el('li', null, 'group-line'), open = el('button', post.title, 'group-line-title');
    open.type = 'button';
    open.addEventListener('click', () => onOpen(post.id));
    row.append(el('span', '#' + (index + 1), 'group-line-number'), open, el('span', cardDay(cardOf(post).at), 'group-line-day'));
    return row;
  }
  // posts: 보일 차례대로. canManage: ⋯를 보일지
  function draw(group, posts, canManage) {
    title.textContent = group.name;
    count.textContent = posts.length + '편';
    empty.hidden = posts.length > 0;
    more.hidden = !canManage;
    more.setAttribute('aria-label', group.name + ' 더 보기');
    list.replaceChildren(...posts.map(line));
  }
  return {element, draw, focus:() => title.focus({preventScroll:true})};
}
