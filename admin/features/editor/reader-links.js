// 글 읽기의 글 링크: 이 글이 이은 글과 백링크를 읽고, 백링크 목록을 그린다.
import { el } from '../../design/ui.js';
import { plain } from '../../shared/post/comment-logic.js';
import { linkingSentence, postAddress } from '../../shared/post/post-link.js';

// backlinks: 이 글을 이은 글들 [{id, title, sentence}]
export function backlinkList(backlinks) {
  const box = el('section', null, 'reader-links'), list = el('ul');
  box.append(el('h3', '백링크 ' + backlinks.length), list);
  list.append(...backlinks.map(({id, title, sentence}) => {
    const row = el('li'), link = el('a');
    link.dataset.post = id;
    link.href = postAddress(id);
    link.append(el('b', title), el('span', sentence));
    row.append(link);
    return row;
  }));
  return box;
}
// 이 글이 이은 글의 제목과, 이 글을 이은 글의 문장. 못 읽으면 null
export async function readLinks(client, draftId) {
  const blog = client.schema('blog');
  const found = await blog.from('draft_links').select('from_draft_id,to_draft_id').or(`from_draft_id.eq.${draftId},to_draft_id.eq.${draftId}`);
  if (found.error) return null;
  const from = new Set(found.data.map(row => row.from_draft_id)), ids = [...new Set(found.data.flatMap(row => [row.from_draft_id, row.to_draft_id]))];
  from.delete(draftId);
  if (!ids.length) return {linked:new Map(), backlinks:[]};
  const {data, error} = await blog.from('drafts').select('id,title,trashed_at,created_at,draft_paragraphs(position,content)').in('id', ids)
    .like('draft_paragraphs.content', `%[[${draftId} %`).not('draft_paragraphs.position', 'is', null).order('created_at', {ascending:false}).order('id');
  if (error) return null;
  return {linked:new Map(data.map(row => [row.id, {title:row.title, trashed:Boolean(row.trashed_at)}])),
    backlinks:data.filter(row => from.has(row.id) && !row.trashed_at).map(row => ({id:row.id, title:row.title,
      sentence:plain(linkingSentence([...row.draft_paragraphs].sort((a, b) => a.position - b.position)[0]?.content ?? '', draftId))}))};
}
