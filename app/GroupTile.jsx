'use client';
// 홈의 글묶음 카드. 든 글의 표지 세 장이 겹쳐 있고 그 앞에 유리가 놓인다. 누르면 든 글이 팝업으로 열린다.
import {popup} from './design/popup.js';
import {el} from './design/ui.js';
import {Cover} from './Cover';

const kinds = {series:'시리즈', project:'프로젝트'};
// 뒤에서 앞으로: 왼쪽, 오른쪽, 가운데
const places = [['4%','13%','-7deg'], ['46%','10%','7deg'], ['25%','4%','0deg']];

function open(group, posts) {
  const box = popup({title:group.name, onClose:() => box.element.remove()});
  const list = el('ol', null, 'group-list');
  list.append(...posts.map((post, i) => {
    const row = el('li'), link = el('a', post.title), time = el('time', post.date.slice(5).replace('-', '.'));
    link.href = '/notes/' + post.slug + '/';
    time.dateTime = post.date;
    if (group.type === 'series') row.append(el('span', String(i + 1), 'group-number'));
    const cover = el(post.cover ? 'img' : 'span', null, 'group-thumb');
    if (post.cover) { cover.src = post.cover; cover.alt = ''; }
    row.append(cover, link, time);
    return row;
  }));
  box.body.append(el('p', `${kinds[group.type]} · ${posts.length}편`, 'group-sub'), list);
  box.open();
}

export default function GroupTile({group, posts}) {
  const front = posts.slice(0, 3).reverse();
  return <button className="tile-group" type="button" aria-haspopup="dialog" onClick={() => open(group, posts)}>
    <span className="group-back" aria-hidden="true">{front.map(post => <span key={post.slug}>{post.cover && <img className="cover-ground" src={post.cover} alt=""/>}</span>)}</span>
    {front.map((post, i) => {
      const [x, y, turn] = places[i + 3 - front.length];
      return <span key={post.slug} className="group-card" aria-hidden="true" style={{'--x':x, '--y':y, '--turn':turn}}>{post.cover && <Cover src={post.cover}/>}</span>;
    })}
    <span className="group-glass"><b>{group.name}</b><small>{kinds[group.type]} · {posts.length}편</small></span>
  </button>;
}
