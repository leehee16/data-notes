// 글마다 공개 고르기: 홈에 보일 카드 / 나만 보기, 글만, 글과 코멘트. 저장한 순간의 글과 코멘트가 나간다.
import { button, el } from '../../design/ui.js';
import { popup } from '../../design/popup.js';
import { countNotes, notesLine, publicLabel, publicState, saveLabel, shows } from './public-logic.js';

const columns = 'id,title,revision,cover_image_id,blog_draft_paragraphs(position,content,blog_comments(id)),blog_publications(comments_public)';

// 공개 상태와 '바뀜'. 목록과 읽기 화면이 같이 쓴다. post: {id, title, blog_publications, changed}, onChanged(): '바뀜'을 눌렀을 때
export function publicStatus(post, onChanged) {
  const live = post.blog_publications, name = publicLabel(live);
  const state = el(live ? 'a' : 'span', name, 'draft-row-public');
  if (!live) return [state];
  // 공개한 글은 누르면 방문자가 보는 글이 새 창에 열린다.
  state.href = '/notes/published-' + post.id + '/';
  state.target = '_blank';
  state.rel = 'noopener';
  state.setAttribute('aria-label', `${post.title} ${name}, 공개된 글 열기`);
  if (!post.changed) return [state];
  const changed = el('button', '바뀜', 'draft-row-changed');
  changed.type = 'button';
  changed.setAttribute('aria-label', post.title + ' 바뀜, 다시 공개하기');
  changed.onclick = onChanged;
  return [state, ' · ', changed];
}
// 공개한 뒤에 바뀐 글의 번호들. id를 주면 그 글만 본다. 못 읽으면 null
export async function changedPosts(client, id) {
  const query = client.rpc('blog_changed_publications');
  const {data, error} = await (id ? query.eq('draft_id', id) : query);
  return error ? null : new Set(data.map(row => row.draft_id));
}

// showImages: 표지 주소를 넣는 함수(admin/images.js). onSaved(글 id, {comments_public} 또는 null), onGone(글 id): 그 사이에 글이 바뀌었을 때
export function mountPublicPicker(client, owner, {notice, showImages, onSaved, onGone}) {
  let draft = null, changed = false, disposed = false, request = 0;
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
  const card = el('div', null, 'public-card');
  box.body.append(card, group);
  const submit = button('저장', {primary:true, submit:true});
  box.foot.append(button('취소', {onClick:box.requestClose}), submit);
  const picked = () => inputs.find(input => input.checked).value;
  const name = () => { submit.textContent = saveLabel(picked(), changed); };
  group.addEventListener('change', name);

  // 홈에 보일 카드. 모양은 홈의 카드(app/PostTile.jsx)와 같은 CSS를 쓴다. 표지가 없으면 제목만 창 위에 둔다.
  function drawCard({title, cover_image_id:id}) {
    card.hidden = !id;
    box.heading.textContent = id ? '공개' : title;
    if (!id) { card.replaceChildren(); return; }
    const tile = el('div', null, 'tile post-tile tile-cover');
    for (const className of ['cover-ground', 'cover-art']) {
      const image = el('img', null, className);
      image.alt = '';
      image.dataset.image = id;
      tile.append(image);
    }
    tile.append(el('p', title, 'post-tile-title'));
    card.replaceChildren(tile);
  }

  async function open(row) {
    const token = ++request;
    notice.busy('불러오는 중…');
    const [{data, error}, found] = await Promise.all([
      client.from('blog_drafts').select(columns).eq('author_id', owner).eq('id', row.id).is('trashed_at', null).maybeSingle(),
      changedPosts(client, row.id)]);
    if (disposed || token !== request) return;
    if (error || !data || !found) { notice.bad('글을 불러오지 못했어요. 새로고침을 눌러 주세요.'); return; }
    notice.clear();
    draft = data;
    changed = found.has(data.id);
    drawCard(data);
    group.setAttribute('aria-label', data.title + ' 공개');
    lines.get('post_and_comments').textContent = notesLine(countNotes(data.blog_draft_paragraphs));
    const now = publicState(data.blog_publications);
    for (const input of inputs) input.checked = input.value === now;
    name();
    box.open(inputs.find(input => input.checked));
    void showImages(card);
  }
  async function save() {
    const show = picked();
    if (show === publicState(draft.blog_publications) && !changed) { box.close(); return; }
    box.setBusy(true);
    notice.busy('저장 중…');
    const {error} = await client.rpc('blog_set_public', {p_draft:draft.id, p_revision:draft.revision, p_show:show});
    if (disposed) return;
    box.setBusy(false);
    if (error?.code === 'PT409' || error?.code === 'PT404') { box.close(); onGone(draft.id); return; }
    if (error) { notice.bad('저장하지 못했어요. 다시 눌러 주세요.'); return; }
    box.close();
    notice.ok(show === 'private' ? '이제 나만 볼 수 있어요.' : '공개했어요.');
    onSaved(draft.id, show === 'private' ? null : {comments_public:show === 'post_and_comments'});
  }
  return {element:box.element, open, close() { request++; box.close(); }, dispose() { disposed = true; box.close(); }};
}
