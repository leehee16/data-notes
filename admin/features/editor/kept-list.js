// 남긴 것: 모든 글에 남긴 코멘트와 답을 새것부터. 누르면 그 글의 그 자리로 간다.
import { createListPager, listPageSize, revealPageTop } from '../../design/list-pager.js';
import { el, empty as emptyText } from '../../design/ui.js';
import { askBlock, brief, stamp } from './comment-logic.js';

const columns = 'id,quote,content,created_at,blog_writers(name),blog_draft_paragraphs!inner(position,content,draft_id,blog_drafts!inner(title,trashed_at))';

export function mountKeptList(client, {onOpen, onChange, onFail}) {
  const element = el('div', null, 'kept');
  const rows = el('ul', null, 'draft-rows');
  const empty = emptyText('아직 남긴 코멘트나 답이 없어요.');
  empty.hidden = true;
  let page = 0, total = null, disposed = false, request = 0;
  const pager = createListPager(rows, '남긴 것 페이지', async direction => {
    const fromButton = pager.element.contains(document.activeElement);
    page += direction;
    if (await refresh()) revealPageTop(rows, fromButton);
    else { page -= direction; onFail(); }
  });
  element.append(empty, rows, pager.element);

  function rowElement(item) {
    const place = item.blog_draft_paragraphs, asked = askBlock(place.content);
    const li = el('li', null, 'kept-row');
    const open = el('button', null, 'kept-open');
    open.type = 'button';
    open.addEventListener('click', () => onOpen(place.draft_id, item.id));
    const head = el('span', null, 'kept-head');
    const time = el('time', stamp(item.created_at));
    time.dateTime = item.created_at;
    if (item.blog_writers) head.append(el('span', item.blog_writers.name));
    head.append(time, el('span', asked ? '답' : '코멘트', 'ui-tag'), el('span', place.blog_drafts.title, 'kept-title'));
    const source = el('span', asked?.question ?? item.quote ?? brief(place.content), 'kept-source');
    if (asked) source.dataset.ask = '';
    if (place.position === null) source.dataset.gone = '';
    open.append(head, source, el('span', item.content, 'kept-text'));
    li.append(open);
    return li;
  }

  // 다 읽으면 true, 못 읽으면 false
  async function refresh() {
    const token = ++request;
    const from = page * listPageSize;
    const {data, error, count} = await client.from('blog_comments').select(columns, {count:'exact'})
      .is('blog_draft_paragraphs.blog_drafts.trashed_at', null)
      .order('created_at', {ascending:false}).order('id').range(from, from + listPageSize - 1);
    if (disposed || token !== request) return false;
    if (error) return false;
    total = count ?? data.length;
    empty.hidden = total > 0;
    rows.replaceChildren(...data.map(rowElement));
    const pages = Math.max(1, Math.ceil(total / listPageSize));
    pager.update(page, page + 1 < pages, pages);
    onChange?.(total);
    return true;
  }
  return {element, refresh, get total() { return total; }, dispose() { disposed = true; rows.replaceChildren(); }};
}
