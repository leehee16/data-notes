// 글의 지난 버전을 팝업으로 연다. 코멘트를 남긴 문구에 밑줄을 긋고 그 자리로 간다.
import { el } from '../../design/ui.js';
import { popup } from '../../design/popup.js';
import { cardDay, postTime } from '../../design/card-day.js';
import { writerName } from '../../design/badges.js';
import { mountBlocks } from '../../shared/post/blocks-view.js';
import { wrapText } from '../../shared/post/mark-text.js';
import { findQuote } from '../../shared/post/comment-logic.js';

// 그 버전에서 코멘트가 붙은 곳. 문구가 없는 코멘트는 문단(content)과 글자가 같은 덩어리.
function spot(text, comment, content, markdown, entities) {
  const at = findQuote(text.textContent, comment);
  if (at >= 0) {
    wrapText(text, at, at + comment.quote.length, () => el('mark', null, 'reader-mark'));
    return text.querySelector('.reader-mark');
  }
  const same = el('div');
  same.innerHTML = markdown.render(content, {entities});
  const words = same.textContent.trim();
  const found = words && [...text.children].find(node => node.textContent.trim() === words);
  if (found) found.dataset.lit = '';
  return found || null;
}

// id: 버전의 번호. 연 팝업을 돌려주고, 못 읽으면 null
export async function openVersion(client, {id, comment, content, markdown, queries, entities}) {
  const {data, error} = await client.schema('blog').from('draft_versions').select('title,body,saved_at,writers(name,badge)').eq('id', id).maybeSingle();
  if (error || !data) return null;
  const box = popup({title:'그때 글', wide:true, className:'old-version', onClose:() => box.element.remove()});
  const meta = el('p', null, 'reader-meta');
  if (data.writers) meta.append(writerName(data.writers.name, data.writers.badge), ' · ');
  meta.append(cardDay(data.saved_at) + ' ' + postTime(data.saved_at));
  const text = el('div', null, 'reader-para-text');
  text.innerHTML = markdown.render(data.body, {entities});
  // 지난 글의 쿼리는 저절로 실행하지 않는다.
  queries.stop([...text.querySelectorAll('[data-blk="data"]')].map(node => node.dataset.text));
  for (const link of text.querySelectorAll('a:not([data-post])')) { link.target = '_blank'; link.rel = 'noopener noreferrer'; }
  const place = spot(text, comment, content, markdown, entities);
  box.body.append(el('h3', data.title, 'reader-title'), meta, text);
  box.open();
  mountBlocks(text, popup);
  place?.scrollIntoView?.({block:'center'});
  return box;
}
