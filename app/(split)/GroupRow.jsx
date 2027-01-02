'use client';
// 목록의 묶음 줄. 누르면 든 글이 묶음의 차례대로 팝업에 열린다.
import {popup} from '../design/popup.js';
import {el} from '../design/ui.js';
import {groupRow} from '../design/glass-card.js';

function open(name, posts) {
  const box = popup({title:name, onClose:() => box.element.remove()});
  const list = el('ul', null, 'glass-inside');
  list.append(...posts.map((post, index) => {
    const link = el('a', post.title);
    link.href = '/notes/' + post.slug + '/';
    return groupRow(post, link, index + 1);
  }));
  box.body.append(el('p', posts.length + '편', 'glass-count-line'), list);
  box.open();
}

export default function GroupRow({name, posts, children}) {
  return <button className="row" type="button" aria-haspopup="dialog" onClick={() => open(name, posts)}>{children}</button>;
}
