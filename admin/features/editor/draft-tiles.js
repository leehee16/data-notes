// 글 목록에 보이는 글 하나: 카드, 리스트의 줄, 휴지통의 줄. 목록은 draft-manager.js가 고르고 놓는다.
import { button, el, icon, iconButton } from '../../design/ui.js';
import { postCard } from '../../design/glass-card.js';
import { writerName } from '../../design/badges.js';
import { cardDay } from '../../design/card-day.js';
import { cardOf } from '../../shared/post/post-summary.js';
import { publicStatus } from './public-picker.js';
import { readToggle } from './draft-read-view.js';

const date = new Intl.DateTimeFormat('ko-KR', {timeZone:'Asia/Seoul', year:'numeric', month:'numeric', day:'numeric'});

export const shapes = {
  more:'M5 12h.01M12 12h.01M19 12h.01',
  edit:'M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16v4zM13.5 6.5l4 4',
  show:'M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z',
  list:'M8.5 6H20M8.5 12H20M8.5 18H20M4 6h.01M4 12h.01M4 18h.01',
  cards:'M4 4h6.5v6.5H4zM13.5 4H20v6.5h-6.5zM4 13.5h6.5V20H4zM13.5 13.5H20V20h-6.5z',
  lock:'M5.5 11h13v9h-13zM8 11V8a4 4 0 0 1 8 0v3',
  group:'M12 4 21 8.5 12 13 3 8.5zM3.5 13 12 17.2 20.5 13M3.5 17 12 21.2 20.5 17',
  tag:'M3.5 12.5v-8a1 1 0 0 1 1-1h8l8 8-9 9zM8 8h.01',
};

// isPicking(): 여러 글을 고르는 중인지. toggle(글 id): 고르거나 뺀다. readDraft(글 id): 읽기로 연다. openMenu(글, 누른 버튼): ⋯. openPublic(글): 공개 팝업
// readOf(글 id): 내 읽음 줄(없으면 null). 읽음 상태를 못 읽는 화면에서는 undefined라 배지를 그리지 않는다. toggleRead(글): 읽음/안 읽음을 바로 바꾼다
export function draftTiles({rights, isPicking, toggle, readDraft, openMenu, openPublic, readOf, toggleRead}) {
  // 글 하나: 홈과 같은 유리 카드. 어디를 눌러도 읽기로 열린다. 오른쪽 위에 ⋯, 왼쪽 위에 공개 상태(자물쇠는 나만 보기, 지구는 공개).
  function cardElement(row) {
    const li = el('li',null,'draft-card'), title = el('button',row.title);
    li.dataset.id = row.id;
    const {more, tick, state} = partsOf(row, title);
    more.classList.add('glass-button');
    state.classList.add('draft-card-state');
    const card = postCard(cardOf(row), title), read = readButton(row, 'draft-card-read');
    if (read) card.querySelector('.glass-pane')?.append(read);
    li.append(card, more, tick, state);
    return li;
  }
  // 읽음 배지 겸 버튼. 읽음 상태를 못 읽는 화면이면 없다
  function readButton(row, className) {
    const read = readOf?.(row.id);
    if (read === undefined) return null;
    const node = readToggle(row, read, () => toggleRead?.(row));
    node.classList.add(className);
    return node;
  }
  // 카드와 리스트의 줄이 같이 쓰는 것: 제목 누르기, ⋯, 고르기 체크, 공개 상태
  function partsOf(row, title) {
    title.type = 'button';
    title.classList.add('draft-open');
    title.onclick = () => { if (isPicking()) toggle(row.id); else readDraft(row.id); };
    const more = iconButton(row.title + ' 더 보기', shapes.more, {className:'ui-row-action draft-more', hint:'더 보기'});
    more.setAttribute('aria-haspopup', 'dialog');
    more.onclick = () => openMenu(row, more);
    const tick = el('span', null, 'draft-tick'), state = el('p', null, 'draft-state');
    tick.append(icon('check'));
    state.append(icon(row.publications ? shapes.show : shapes.lock), ...publicStatus(row, rights.manage && (() => openPublic(row))));
    return {more, tick, state};
  }
  // 리스트의 글 하나: 제목 / 카테고리와 태그 / 공개 상태 / 쓴 사람과 날짜 / ⋯. 넓으면 한 줄, 좁으면 세 줄
  function lineElement(row) {
    const li = el('li', null, 'draft-line'), title = el('button', row.title, 'draft-line-title');
    li.dataset.id = row.id;
    const {more, tick, state} = partsOf(row, title), by = el('p', null, 'draft-line-by'), post = cardOf(row);
    if (post.writer) by.append(writerName(post.writer, post.badge));
    by.append(el('span', cardDay(post.at)));
    const read = readButton(row, 'draft-line-read');
    if (read) state.append(' · ', read);
    li.append(title, el('p', [row.category, ...(row.topics ?? [])].filter(Boolean).join(' · '), 'draft-line-labels'), state, by, more, tick);
    return li;
  }
  return {cardElement, lineElement};
}

// 휴지통의 글 하나: [제목 되살리기] / 카테고리·태그 / 쓴 사람 · 휴지통으로 보낸 날
export function trashRow(row, {rights, restoreRow, pickCategory, pickTopic}) {
  const li = el('li',null,'draft-row');
  li.dataset.id = row.id;
  const top = el('div',null,'draft-row-top');
  const restore = button('되살리기', {small:true, onClick:() => restoreRow(row)});
  restore.setAttribute('aria-label',row.title + ' 되살리기');
  top.append(el('span', row.title,'draft-row-title'));
  if (rights.manage) top.append(restore);
  const labels = el('div',null,'draft-row-labels');
  const label = (value,pick) => {
    const b = el('button', value, 'ui-chip draft-chip');
    b.type = 'button';
    b.onclick = () => pick(value);
    return b;
  };
  if (row.category) labels.append(label(row.category, pickCategory));
  else labels.append(el('span','카테고리 없음','draft-unclassified'));
  for (const value of row.topics ?? []) labels.append(label(value, pickTopic));

  const meta = el('p',null,'draft-row-meta');
  const time = el('time',date.format(new Date(row.trashed_at)));
  time.dateTime = row.trashed_at;
  time.title = '휴지통으로 보낸 날';
  if (row.writers) meta.append(writerName(row.writers.name, row.writers.badge), ' · ');
  meta.append(time);
  li.append(top,labels,meta);
  return li;
}
