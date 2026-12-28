'use client';
// 홈의 묶음 카드. 옆으로 긴 카드에 든 글의 그림이 이어지고, 유리에 이름과 편수가 있다. 누르면 든 글이 팝업으로 열린다.
import {popup} from './design/popup.js';
import {el} from './design/ui.js';
import {groupWord, joined, postCard} from './design/glass-card.js';
import {GlassArt} from './GlassCard';

function open(group, posts) {
  const box = popup({title:group.name, onClose:() => box.element.remove()});
  const list = el('ul', null, 'glass-inside');
  list.append(...posts.map(post => {
    const row = el('li'), link = el('a', post.title);
    link.href = '/notes/' + post.slug + '/';
    row.append(postCard({...post, id:post.slug}, link));
    return row;
  }));
  box.body.append(el('p', posts.length + '편', 'glass-count-line'), list);
  box.open();
}

export default function GroupTile({group, posts}) {
  return <button className="glass-card glass-group" type="button" aria-haspopup="dialog" onClick={() => open(group, posts)}>
    <span className="glass-row">{posts.slice(-joined).reverse().map(post => <GlassArt key={post.slug} post={post}/>)}</span>
    <span className="glass-tag">{groupWord}</span>
    <span className="glass-pane"><b className="glass-title">{group.name}</b><span className="glass-count">{posts.length}편</span></span>
  </button>;
}
