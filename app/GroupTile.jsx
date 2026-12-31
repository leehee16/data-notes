'use client';
// 홈의 묶음 카드. 새 글의 그림 위 유리에 이름과 편수가 있다. 누르면 든 글이 묶음의 차례대로 팝업에 열린다.
import {popup} from './design/popup.js';
import {el} from './design/ui.js';
import {groupRow, groupWord} from './design/glass-card.js';
import {GlassArt} from './GlassCard';

function open(group, posts) {
  const box = popup({title:group.name, onClose:() => box.element.remove()});
  const list = el('ul', null, 'glass-inside');
  list.append(...posts.map((post, index) => {
    const link = el('a', post.title);
    link.href = '/notes/' + post.slug + '/';
    return groupRow(post, link, index + 1);
  }));
  box.body.append(el('p', posts.length + '편', 'glass-count-line'), list);
  box.open();
}

export default function GroupTile({group, posts}) {
  return <button className="glass-card" type="button" aria-haspopup="dialog" onClick={() => open(group, posts)}>
    <GlassArt post={posts.reduce((found, post) => new Date(post.at) > new Date(found.at) ? post : found)}/>
    <span className="glass-tag">{groupWord}</span>
    <span className="glass-pane"><b className="glass-title">{group.name}</b><span className="glass-count">{posts.length}편</span></span>
  </button>;
}
