// 대시보드 맨 위 '새로 온 것': 내가 쓰지 않았고 아직 열지 않은 글을 새 글부터 보여 준다. 글을 열면 글 관리가 blog.draft_views에 적고, 여기서 빠진다.
// 보여 줄 것이 없으면 자리도 없다. 카드 배치(dashboard-layout.js)와는 따로라서 숨기거나 옮기지 않는다.
import {button, el, icon} from '../../design/ui.js';
import {createNotice} from '../../design/notice.js';
import {arrivedText} from './new-logic.js';

const shown = 3; // 한 번에 보이는 글 수. 하나를 열면 다음 글이 올라온다

export function createNewCard({client, owner, hrefOf}) {
  const element = el('section', null, 'new-card');
  const title = el('h2', '새로 온 것', 'workspace-tile-label'), box = el('div', null, 'new-card-box');
  title.id = 'new-card-title';
  element.setAttribute('aria-labelledby', title.id);
  element.hidden = true;
  element.append(title, box);
  const notice = createNotice(element);
  const stop = new AbortController();
  let request = 0;

  function row(draft) {
    const link = el('a', null, 'new-card-row'), text = el('span');
    const url = new URL(hrefOf('editor'), location.origin);
    url.searchParams.set('read', draft.id);
    link.href = url.pathname + url.search;
    text.append(el('b', draft.title), el('small', [draft.writers?.name, arrivedText(draft.created_at)].filter(Boolean).join(' · ')));
    link.append(text, icon('m9 6 6 6-6 6'));
    return link;
  }
  async function load() {
    const token = ++request;
    try {
      const {data, count, error} = await client.schema('blog').from('drafts')
        .select('id,title,created_at,writers!blog_drafts_writer_fkey(name),draft_views(draft_id)', {count:'exact'})
        .eq('author_id', owner).neq('writer', 'hojin').is('trashed_at', null).is('draft_views', null)
        .order('created_at', {ascending:false}).limit(shown)
        .abortSignal(AbortSignal.any([stop.signal, AbortSignal.timeout(10000)]));
      if (token !== request) return;
      if (error) throw error;
      notice.clear();
      title.replaceChildren('새로 온 것', ...(count > shown ? [' ', el('span', String(count), 'new-card-count')] : []));
      box.replaceChildren(...data.map(row));
      element.hidden = !data.length;
    } catch {
      if (token !== request || stop.signal.aborted) return;
      // 보이던 줄이 있으면 그대로 두고 알리기만 한다
      notice.bad('새로 온 것을 불러오지 못했어요. 다시 읽기를 눌러 주세요.');
      if (!box.querySelector('.new-card-row')) box.replaceChildren(button('다시 읽기', {small:true, onClick:load}));
      element.hidden = false;
    }
  }
  // 밤새 열어 둔 화면도 다시 보면 새로 읽는다
  document.addEventListener('visibilitychange', () => { if (!document.hidden && element.isConnected) void load(); }, {signal:stop.signal});
  return {element, load, dispose() { stop.abort(); }};
}
