// 공개 고르기: 홈에 보일 카드(여러 편이면 제목들) / 나만 보기, 글만, 글과 코멘트. 저장한 순간의 글과 코멘트가 나간다.
import { button, el, icon } from '../../design/ui.js';
import { popup } from '../../design/popup.js';
import { postCard } from '../../design/glass-card.js';
import { cardOf, summaryOf } from '../../shared/post/post-summary.js';
import { queriesIn, queryProblem, sameResults } from '../../shared/post/query-run.js';
import { countNotes, notesLine, publicLabel, saveLabel, sharedState, shows, toSave } from './public-logic.js';

const columns = 'id,title,categories(name),revision,created_at,cover_image_id,writers!blog_drafts_writer_fkey(name,badge),draft_paragraphs(position,content,saved_by,comments(id)),publications(comments_public,published_at,publication_query_results(n,columns,rows))';

// 공개 상태와 '바뀜'. 목록과 읽기 화면이 같이 쓴다. post: {id, title, publications, changed}, onChanged(): '바뀜'을 눌렀을 때. 없으면 글자로만 보인다
export function publicStatus(post, onChanged) {
  const live = post.publications, name = publicLabel(live);
  const state = el(live ? 'a' : 'span', name, 'draft-row-public');
  if (!live) return [state];
  openPublished(state, post, name);
  if (!post.changed) return [state];
  if (!onChanged) return [state, ' · 바뀜'];
  const changed = el('button', '바뀜', 'draft-row-changed');
  changed.type = 'button';
  changed.setAttribute('aria-label', post.title + ' 바뀜, 다시 공개하기');
  changed.onclick = onChanged;
  return [state, ' · ', changed];
}
// 공개한 글은 누르면 방문자가 보는 글이 새 창에 열린다.
function openPublished(link, post, name) {
  link.href = '/notes/published-' + post.id + '/';
  link.target = '_blank';
  link.rel = 'noopener';
  link.setAttribute('aria-label', `${post.title} ${name}, 공개된 글 열기`);
}
// 글 목록의 공개 표시: 공개한 글만 제목 뒤에 ✓. 공개한 뒤 바뀌었으면 '바뀜'을 덧붙인다. 공개하지 않은 글에는 아무것도 두지 않는다
export function publishMark(post, onChanged) {
  if (!post.publications) return [];
  const [, ...changed] = publicStatus(post, onChanged);
  const name = publicLabel(post.publications), link = el('a', null, 'draft-published-check');
  openPublished(link, post, name);
  link.title = name;
  link.append(icon('check'));
  return [link, ...changed];
}
// 공개한 뒤에 바뀐 글의 번호들. id를 주면 그 글만 본다. 못 읽으면 null
export async function changedPosts(client, id) {
  const query = client.schema('blog').rpc('changed_publications');
  const {data, error} = await (id ? query.eq('draft_id', id) : query);
  return error ? null : new Set(data.map(row => row.draft_id));
}

const readAtOnce = 50; // 글 번호는 주소에 실리므로 나눠서 읽는다

// showImages: 표지 주소를 넣는 함수(admin/images.js).
// onSaved([{id, publication}]): 저장한 글들. publication은 {comments_public, published_at} 또는 null(나만 보기)
// queries: 글에 든 쿼리를 실행하는 것(query-run.js의 createQueries)
// onGone([글 id]): 그 사이에 바뀌어 저장하지 않은 글들
export function mountPublicPicker(client, owner, {notice, showImages, queries, onSaved, onGone}) {
  let drafts = [], changed = new Set(), disposed = false, saving = false, request = 0;
  const box = popup({title:'공개', changed:() => false, onSubmit:() => void save(), onClose:() => notice.clear('bad')});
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
  const card = el('div', null, 'public-card'), titles = el('ul', null, 'public-titles');
  box.body.append(card, titles, group);
  const submit = button('저장', {primary:true, submit:true});
  box.foot.append(button('취소', {onClick:box.requestClose}), submit);
  const picked = () => inputs.find(input => input.checked)?.value;
  const name = () => {
    submit.textContent = saveLabel(picked(), drafts.some(({id}) => changed.has(id)));
    submit.disabled = !picked();
  };
  group.addEventListener('change', name);

  // 홈에 보일 카드. 표지가 없는 글은 도형이 들어가고, 아직 공개하지 않은 글의 날짜는 오늘이다.
  function drawCard({draft_paragraphs:parts, ...row}) {
    const words = parts.filter(part => part.position !== null).sort((a, b) => a.position - b.position).map(part => part.content);
    card.replaceChildren(postCard(cardOf({...row, summary:summaryOf(words), created_at:Date.now()}), el('p', row.title)));
    void showImages(card);
  }
  function draw() {
    const many = drafts.length > 1;
    box.heading.textContent = many ? drafts.length + '편 공개' : '공개';
    card.hidden = many;
    titles.hidden = !many;
    if (many) titles.replaceChildren(...drafts.map(({title}) => el('li', title))); else drawCard(drafts[0]);
    group.setAttribute('aria-label', many ? box.heading.textContent : drafts[0].title + ' 공개');
    lines.get('post_and_comments').textContent = notesLine(countNotes(drafts.flatMap(draft => draft.draft_paragraphs)));
    name();
  }

  async function read(ids) {
    const parts = [];
    for (let i = 0; i < ids.length; i += readAtOnce) parts.push(client.schema('blog').from('drafts').select(columns)
      .eq('author_id', owner).in('id', ids.slice(i, i + readAtOnce)).is('trashed_at', null));
    const found = await Promise.all(parts);
    if (found.some(({error}) => error)) return null;
    const byId = new Map(found.flatMap(({data}) => data).map(row => [row.id, row]));
    return ids.map(id => byId.get(id)).filter(Boolean);
  }
  // 글에 든 쿼리를 지금 실행해 둔다. 공개하면 이 결과가 저장된다. 앞서 저장한 결과와 다르면 '바뀜'이다.
  async function fill(draft, changed) {
    queries.hold(draft.draft_paragraphs);
    const found = queriesIn(draft.draft_paragraphs);
    if (!found.length) return draft;
    try {
      const results = await Promise.all(found.map(async ({n, query}) => {
        const {columns, rows, fetched_at} = await queries.run(query);
        return {n, query, columns, rows, fetched_at};
      }));
      if (draft.publications && !sameResults(draft.publications.publication_query_results, results)) changed.add(draft.id);
      return {...draft, results};
    } catch (error) {
      return {...draft, problem:error.code === 'held' ? '아직 실행하지 않은 쿼리가 있어요. 글에서 실행한 뒤 공개해 주세요.' : queryProblem(error)};
    }
  }
  // rows: 글 하나 또는 여러 글 [{id}]
  async function open(rows) {
    if (saving) return;
    const ids = [rows].flat().map(({id}) => id), token = ++request;
    notice.busy('불러오는 중…');
    const [data, found] = await Promise.all([read(ids), changedPosts(client, ids.length === 1 ? ids[0] : undefined)]);
    if (disposed || token !== request) return;
    if (!data?.length || !found) { notice.bad('글을 불러오지 못했어요. 새로고침을 눌러 주세요.'); return; }
    const filled = await Promise.all(data.map(draft => fill(draft, found)));
    if (disposed || token !== request) return;
    notice.clear();
    drafts = filled;
    changed = found;
    const now = sharedState(drafts);
    for (const input of inputs) input.checked = input.value === now;
    draw();
    box.open(inputs.find(input => input.checked) ?? inputs[0]);
  }
  // 한 편씩 저장한다. 연결이 끊기면 멈추고, 남은 글은 창에 그대로 두어 다시 누르면 이어서 저장한다.
  async function save() {
    const show = picked(), many = drafts.length > 1;
    if (!show || saving) return;
    const targets = toSave(drafts, show, changed), saved = [], gone = [];
    if (!targets.length) { box.close(); onSaved(drafts.map(({id, publications}) => ({id, publication:publications}))); return; }
    const stuck = show !== 'private' && targets.find(draft => draft.problem);
    if (stuck) { notice.bad((many ? stuck.title + ': ' : '') + stuck.problem); return; }
    saving = true;
    let failed = false, blocked = null;
    for (const draft of targets) {
      box.setBusy(true); // 한 편마다 다시: 오래 걸려도 저장하는 동안에는 닫히지 않는다
      notice.busy(many ? `저장 중… ${saved.length + gone.length + 1}/${targets.length}` : '저장 중…');
      const row = {p_draft:draft.id, p_revision:draft.revision, p_show:show};
      const {error} = await (show !== 'private' && draft.results
        ? client.schema('blog').rpc('set_public_with_results', {...row, p_results:draft.results})
        : client.schema('blog').rpc('set_public', row));
      if (disposed) return;
      if (error?.code === 'PT409' || error?.code === 'PT404') { gone.push(draft.id); continue; }
      if (error?.code === 'PT422') { blocked = draft; break; } // 엔티티가 든 글(DB의 blog.set_public)
      if (error) { failed = true; break; }
      saved.push(draft);
    }
    saving = false;
    box.setBusy(false);
    const kept = drafts.filter(draft => !targets.includes(draft));
    const results = [...kept.map(({id, publications}) => ({id, publication:publications})),
      ...saved.map(({id, publications}) => ({id, publication:show === 'private' ? null : {comments_public:show === 'post_and_comments', published_at:publications?.published_at ?? new Date().toISOString()}}))];
    if (failed || blocked) {
      if (many && results.length) onSaved(results);
      drafts = targets.filter(draft => !saved.includes(draft)); // 바뀐 글도 두어 다음에 알린다
      if (many) draw();
      notice.bad(blocked ? (many ? blocked.title + ': ' : '') + '엔티티가 든 글은 아직 공개할 수 없어요.'
        : saved.length ? `${saved.length}편을 저장했고 ${drafts.length}편이 남았어요. 다시 눌러 주세요.` : '저장하지 못했어요. 다시 눌러 주세요.');
      return;
    }
    box.close();
    if (results.length) onSaved(results);
    if (gone.length) { onGone(gone); return; }
    notice.ok(show === 'private' ? '이제 나만 볼 수 있어요.' : many ? `${saved.length}편을 공개했어요.` : '공개했어요.');
  }
  return {element:box.element, open, close() { request++; box.close(); }, dispose() { disposed = true; box.close(); }};
}
