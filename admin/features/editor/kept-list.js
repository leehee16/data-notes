// 코멘트 탭: 모든 글에 남긴 코멘트와 답을 새것부터. 누르면 그 글의 그 자리로 간다.
import { createListPager, listPageSize, revealPageTop } from '../../design/list-pager.js';
import { writerName } from '../../design/badges.js';
import { el, empty as emptyText } from '../../design/ui.js';
import { askBlock, brief, stamp } from '../../shared/post/comment-logic.js';

const columns = 'id,draft_id,quote,content,created_at,reply_to,writers(name,badge),drafts!comments_draft_id_fkey!inner(title,trashed_at),draft_paragraphs(position,content)';

export function mountKeptList(client, {catalog, onOpen, onChange, onFail}) {
  const element = el('div', null, 'kept');
  const rows = el('ul', null, 'draft-rows');
  const empty = emptyText('아직 남긴 코멘트나 답이 없어요.');
  empty.hidden = true;
  let page = 0, total = null, disposed = false, request = 0;
  const pager = createListPager(rows, '코멘트 페이지', async direction => {
    const fromButton = pager.element.contains(document.activeElement);
    page += direction;
    if (await refresh()) revealPageTop(rows, fromButton);
    else { page -= direction; onFail(); }
  });
  element.append(empty, rows, pager.element);

  function rowElement(item) {
    const place = item.draft_paragraphs, asked = place && askBlock(place.content); // 글 전체 코멘트는 문단이 없다
    const li = el('li', null, 'kept-row');
    const open = el('button', null, 'kept-open');
    open.type = 'button';
    open.addEventListener('click', () => onOpen(item.draft_id, item.id));
    const head = el('span', null, 'kept-head');
    const time = el('time', stamp(item.created_at));
    time.dateTime = item.created_at;
    if (item.writers) head.append(writerName(item.writers.name, item.writers.badge));
    head.append(time, el('span', item.reply_to ? '답글' : asked ? '답' : '코멘트', 'ui-tag'), el('span', item.drafts.title, 'kept-title'));
    const source = el('span', asked?.question ?? item.quote ?? (place ? brief(place.content) : '글 전체'), 'kept-source');
    if (asked) source.dataset.ask = '';
    if (place && place.position === null) source.dataset.gone = '';
    open.append(head, source, el('span', item.content, 'kept-text'));
    li.append(open);
    return li;
  }

  // 다 읽으면 true, 못 읽으면 false
  async function refresh() {
    const token = ++request;
    const from = page * listPageSize;
    const {data, error, count} = await client.schema('blog').from('comments').select(columns, {count:'exact'})
      .is('drafts.trashed_at', null)
      .order('created_at', {ascending:false}).order('id').range(from, from + listPageSize - 1);
    await catalog.ready;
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
