// 글 링크를 넣을 때 고르는 글들. 제목만 읽어 두고 쓰는 칸의 [[ 목록과 '글 링크' 창이 같이 쓴다.
import { el, empty } from '../../design/ui.js';
import { popup } from '../../design/popup.js';
import { matchesWords, searchWords } from '../../search.js';
import { publicLabel } from './public-logic.js';

const columns = 'id,title,trashed_at,categories(name),publications(comments_public)';
const about = ({category, shown}) => [category, shown].filter(Boolean).join(' · ');

// onRead(): 제목을 새로 읽은 뒤
export function createPostTitles(client, owner, onRead) {
  let posts = new Map(), self = null;
  const live = () => [...posts.values()].filter(post => !post.trashed && post.id !== self);
  async function read() {
    const {data, error} = await client.schema('blog').from('drafts').select(columns).eq('author_id', owner).order('updated_at', {ascending:false}).order('id');
    if (error) return false;
    posts = new Map(data.map(row => [row.id, {id:row.id, title:row.title, trashed:Boolean(row.trashed_at), category:row.categories?.name ?? '', shown:publicLabel(row.publications)}]));
    onRead();
    return true;
  }
  // 제목에 낱말이 모두 든 글. 최근에 고친 글부터
  function find(text) {
    const words = searchWords(text);
    return live().filter(({title}) => matchesWords([title], words));
  }
  const named = title => live().filter(post => post.title.trim() === title.trim());
  // 창에서 하나를 고른다. 고르지 않으면 null
  function choose() {
    return new Promise(resolve => {
      let picked = null;
      const box = popup({title:'글 링크', onSubmit:() => list.querySelector('button')?.click(), onClose() { box.element.remove(); resolve(picked); }});
      const search = el('input', null, 'control'), list = el('div', null, 'post-choices');
      search.type = 'search';
      search.placeholder = '글 검색';
      search.setAttribute('aria-label', '글 검색');
      const draw = () => {
        const found = find(search.value);
        list.replaceChildren(...found.length ? found.map(post => {
          const pick = el('button', null, 'post-choice');
          pick.type = 'button';
          pick.append(el('span', post.title), el('small', about(post)));
          pick.addEventListener('click', () => { picked = post; box.close(); });
          return pick;
        }) : [empty('찾은 글이 없어요.')]);
      };
      search.addEventListener('input', draw);
      draw();
      box.body.append(search, list);
      box.open(search);
      void read().then(ok => { if (ok && box.isOpen) draw(); });
    });
  }
  return {read, find, named, choose, about, get:id => posts.get(id),
    // 지금 쓰는 글. 저를 잇는 링크는 고르지 않는다
    writing(id) { self = id; void read(); },
    problem:title => named(title).length > 1 ? '같은 제목의 글이 여럿이에요' : '이 제목의 글이 없어요'};
}
