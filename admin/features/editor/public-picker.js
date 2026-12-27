// 글마다 공개 고르기: 나만 보기 / 글만 / 글과 코멘트. 저장한 순간의 글과 코멘트가 나간다.
import { button, el } from '../../design/ui.js';
import { popup } from '../../design/popup.js';
import { countNotes, isStale, notesLine, publicState, shows } from './public-logic.js';

const columns = 'id,title,category,revision,cover_image_id,blog_draft_paragraphs(position,content,blog_comments(id)),' +
  'blog_publications(title,category,cover_image_id,paragraphs,comments_public,blog_publication_comments(comment_id))';

// onSaved(글 id, {comments_public} 또는 null), onGone(): 그 사이에 글이 바뀌었을 때
export function mountPublicPicker(client, owner, {notice, onSaved, onGone}) {
  let draft = null, stale = false, disposed = false, request = 0;
  const box = popup({changed:() => false, onSubmit:() => void save(), onClose:() => notice.clear('bad')});
  const group = el('div', null, 'public-choices');
  group.setAttribute('role', 'radiogroup');
  const lines = new Map();
  const inputs = shows.map(([value, label]) => {
    const row = el('label', null, 'public-choice'), input = el('input'), line = el('small');
    input.type = 'radio';
    input.name = 'public';
    input.value = value;
    lines.set(value, line);
    row.append(input, el('span', label), line);
    group.append(row);
    return input;
  });
  lines.get('private').textContent = '로그인한 나에게만 보여요';
  lines.get('post').textContent = '방문자에게는 글만 보여요';
  const note = el('p', '공개한 뒤에 바뀐 것이 있어요. 저장하면 지금 글로 나가요.', 'public-note');
  box.body.append(group, note);
  box.foot.append(button('취소', {onClick:box.requestClose}), button('저장', {primary:true, submit:true}));

  async function open(row) {
    const token = ++request;
    notice.busy('불러오는 중…');
    const {data, error} = await client.from('blog_drafts').select(columns).eq('author_id', owner).eq('id', row.id).is('trashed_at', null).maybeSingle();
    if (disposed || token !== request) return;
    if (error || !data) { notice.bad('글을 불러오지 못했어요. 새로고침을 눌러 주세요.'); return; }
    notice.clear();
    draft = data;
    stale = isStale(data);
    note.hidden = !stale;
    box.heading.textContent = data.title;
    group.setAttribute('aria-label', data.title + ' 공개');
    lines.get('post_and_comments').textContent = notesLine(countNotes(data.blog_draft_paragraphs));
    const now = publicState(data.blog_publications);
    for (const input of inputs) input.checked = input.value === now;
    box.open(inputs.find(input => input.checked));
  }
  async function save() {
    const show = inputs.find(input => input.checked).value;
    if (show === publicState(draft.blog_publications) && !stale) { box.close(); return; }
    box.setBusy(true);
    notice.busy('저장 중…');
    const {error} = await client.rpc('blog_set_public', {p_draft:draft.id, p_revision:draft.revision, p_show:show});
    if (disposed) return;
    box.setBusy(false);
    if (error?.code === 'PT409' || error?.code === 'PT404') { box.close(); onGone(); return; }
    if (error) { notice.bad('저장하지 못했어요. 다시 눌러 주세요.'); return; }
    box.close();
    notice.ok(show === 'private' ? '이제 나만 볼 수 있어요.' : '공개했어요.');
    onSaved(draft.id, show === 'private' ? null : {comments_public:show === 'post_and_comments'});
  }
  return {element:box.element, open, close() { request++; box.close(); }, dispose() { disposed = true; box.close(); }};
}
