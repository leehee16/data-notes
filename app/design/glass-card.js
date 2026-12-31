// 유리 카드(모양은 glass.css). 글은 그림 위 유리에 제목, 짧은 요약, 쓴 사람과 날짜. 묶음은 같은 한 칸 카드에 새 글의 그림, 유리에 이름과 편수.
// 왼쪽 위 작은 유리에 글은 카테고리, 묶음은 '묶음'.
// 작업공간의 글 관리와 홈의 팝업이 쓴다. 홈의 카드(app/GlassCard.jsx)도 같은 모양을 쓴다.
import { el } from './ui.js';
import { writerName } from './badges.js';
import { cardDay } from './card-day.js';
import { shapeOf, shapeType } from './post-shape.js';

export const groupWord = '묶음';
// 그림 자리. 글 {id, image, cover, coverType}. image: 이미지 번호(주소는 admin/images.js가 넣는다), cover: 바로 쓰는 주소. 둘 다 없으면 도형
export function glassArt({id, image, cover, coverType}) {
  const art = el('span', null, 'glass-art');
  art.setAttribute('aria-hidden', 'true');
  for (const name of ['glass-ground', 'glass-picture']) {
    const picture = el('img', null, name);
    picture.alt = '';
    if (image) picture.dataset.image = image;
    else { picture.src = cover || shapeOf(id); picture.dataset.type = cover ? coverType : shapeType; }
    art.append(picture);
  }
  return art;
}
// 글 카드. post.category: 카테고리(없으면 왼쪽 위가 빈다), post.at: 날짜(card-day.js). post.when: 날짜 대신 적을 글자. title: 제목 자리에 넣을 요소(누르면 열리는 버튼이나 링크), tag: 카드의 요소 이름
export function postCard(post, title, tag = 'div') {
  const card = el(tag, null, 'glass-card'), pane = el('span', null, 'glass-pane');
  title.classList.add('glass-title');
  pane.append(title);
  if (post.summary) pane.append(el('span', post.summary, 'glass-summary'));
  const by = el('span', null, 'glass-by');
  if (post.writer) by.append(writerName(post.writer, post.badge, 'b'));
  by.append(el('span', post.when ?? cardDay(post.at)));
  pane.append(by);
  card.append(glassArt(post), ...(post.category ? [el('span', post.category, 'glass-tag')] : []), pane);
  return card;
}
// 묶음 카드. posts는 먼저 쓴 글부터이고, 그림은 가장 새 글의 것이다. 든 글이 없으면 이름으로 정한 도형
export function groupCard(posts, title, tag = 'div') {
  const card = el(tag, null, 'glass-card'), pane = el('span', null, 'glass-pane');
  title.classList.add('glass-title');
  pane.append(title, el('span', posts.length + '편', 'glass-count'));
  card.append(glassArt(posts.at(-1) ?? {id:title.textContent}), el('span', groupWord, 'glass-tag'), pane);
  return card;
}
// 묶음 팝업의 글 한 줄: #번호, 제목, 날짜. title: 누르면 열리는 버튼이나 링크
export function groupRow(post, title, number) {
  const row = el('li');
  title.classList.add('group-post');
  row.append(el('span', '#' + number, 'group-post-number'), title, el('span', cardDay(post.at), 'group-post-day'));
  return row;
}
