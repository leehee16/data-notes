import { threadAction } from './comment-state.js';
// 글 읽기: 왼쪽은 글, 오른쪽은 같은 높이의 코멘트, 맨 끝은 길(post-road.js). 글 속 질문 칸에는 그 자리에서 답을 쓴다.
// 좁은 화면은 코멘트 칸을 접고, 문단 옆 숫자를 누르면 팝업으로 연다.
import { button, chips, el } from '../../design/ui.js';
import { ask, popup } from '../../design/popup.js';
import { createNotice } from '../../design/notice.js';
import { cardDay, postTime } from '../../design/card-day.js';
import { writerName } from '../../design/badges.js';
import { createMarkdown } from './markdown.js';
import { mountBlocks } from '../../shared/post/blocks-view.js';
import { wrapText } from '../../shared/post/mark-text.js';
import { mountRoad } from '../../shared/post/post-road.js';
import { roadFor } from '../../shared/post/road-logic.js';
import { changedPosts, publicStatus } from './public-picker.js';
import { settled } from '../../back.js';
import { openVersion } from './old-version.js';
import { askBlock, findQuote, brief, stackCards, threads } from '../../shared/post/comment-logic.js';
import { drawLinks } from '../../shared/post/post-link.js';
import { askElement } from './reader-ask.js';
import { mountCompose } from './reader-compose.js';
import { backlinkList, readLinks } from './reader-links.js';
import { byline, noteBox } from './reader-parts.js';
import { mountSelect } from './reader-select.js';
import { createEntityPanel } from './entity-panel.js';
import { readEntities } from './entity-context.js';
import { entityIdsIn } from '../../shared/post/entity-ref.js';
import { readBadge } from './draft-read-view.js';
import { readRowFor } from './read-logic.js';
import { loadRead, saveRead, clearRead } from './draft-reads.js';

const fields = 'id,writer,resolved_at,thread_revision,quote,before_text,after_text,content,created_at,reply_to,comment_set_id,draft_version_id,writers(name,badge)';

// onShow(글 id): 글을 보이기 바로 전. false면 열지 않는다. onBack(): 목록으로
// rights: 이 계정이 할 수 있는 것(rights.js). onEdit(글 id, 누른 버튼): 편집을 연다. 열었으면 true. onPublic(글): 공개 팝업을 연다
export function mountReader(client, owner, {rights, queries, catalog, onShow, onBack, onEdit, onPublic, worklogHref = null}) {
  const element = el('section', null, 'reader');
  element.hidden = true;
  element.setAttribute('aria-label', '글 읽기');
  const notice = createNotice(element);
  const markdown = createMarkdown();
  const top = el('div', null, 'reader-top');
  const readButton = button('읽음으로 표시', {onClick:() => void toggleRead()});
  readButton.classList.add('reader-read-toggle');
  const edit = button('편집', {onClick:() => void openEditor()});
  top.append(button('목록으로', {onClick:() => void leave()}), readButton, edit);
  if (rights.manage) top.append(button('공개', {primary:true, onClick:() => onPublic(post)}));
  const card = el('div', null, 'ui-card reader-card');
  // 글자 고르기 → '코멘트' 버튼
  const select = mountSelect({element, isOpen:() => Boolean(text), places:() => places, writable:() => writable(), start:(place, anchor) => writing.start(place, anchor)});
  const {picker, hidePicker} = select;
  const entityPanel = createEntityPanel({client, worklogHref, onJump:target => { void jumpEntity(target); }});
  element.append(top, card, picker);

  let versions = []; // 이 글의 버전 id를 오래된 것부터
  let sets = [], view = '', me = null, picks = null, lostBox = null; // 코멘트 판 [{id, writer, name}], 보는 판('' 전체, 'new' 아직 비어 있는 새 판), 이 계정, 판 고르는 줄, 지금 글에 없는 자리
  let post = null, status = null, when = null; // 지금 읽는 글과, 그 글의 공개 상태와 날짜가 놓인 자리
  let readRow = null, readOk = true, readLine = null, readBusy = false; // 내 읽음 줄, 읽음 상태를 쓸 수 있는지, 상태를 적을 자리
  let request = 0, disposed = false, places = [], text = null, side = null;
  let env = {};
  let entities = new Map(); // 이 글에서 가리킨 엔티티 정보(번호 → 행). 보관·권한 밖은 빠진다
  let openedEntity = null; // 패널을 연 참조(돌아올 때 초점을 다시 놓을 자리)
  const returnSeats = new Map(); // 다른 글의 문장으로 갔다가 돌아올 때 이 글에서 누른 참조(글 번호 → {entityId, tokenIndex})
  let linked = new Map(), backlinks = []; // 이 글이 이은 글들(번호 → {title, trashed}), 이 글을 이은 글들 [{id, title, sentence}]
  const narrow = () => !side || getComputedStyle(side).display === 'none';
  const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(() => layout()) : null;
  // 글 옆 길: 목차와 코멘트가 몰린 곳
  const road = mountRoad(card, {popup, read() {
    if (!text) return null;
    const live = places.filter(place => place.position !== null);
    const notes = place => place.ask ? 0 : shown(place).length;
    return {...roadFor(live.map(place => place.content), live.reduce((sum, place) => sum + notes(place), 0)), text,
      places:live.map(place => ({node:place.row, notes:notes(place)}))};
  }});

  // ---- 코멘트 판: 한 사람이 이 글에 단 코멘트 한 벌. '호진 #1, #2'는 만든 순서다.
  const setsOf = writer => sets.filter(set => set.writer === writer);
  const numberOf = set => '#' + (setsOf(set.writer).indexOf(set) + 1);
  const shown = place => view ? place.comments.filter(comment => comment.comment_set_id === view) : place.comments;
  // 제 판이나 전체를 볼 때만 새로 쓴다. 남의 판에는 답글만 단다.
  const writable = () => rights.create && (!view || view === 'new' || sets.some(set => set.id === view && set.writer === me?.key));
  function drawPicks() {
    if (!picks) return;
    const people = [...new Set([me?.key, ...sets.map(set => set.writer)])];
    const items = [{value:'', label:'전체'}, ...people.flatMap(writer => [...setsOf(writer).map(set => ({value:set.id, label:`${set.name} ${numberOf(set)}`})),
      ...(writer === me?.key && view === 'new' ? [{value:'new', label:`${me.name} #${setsOf(writer).length + 1}`}] : [])])];
    const line = chips(items, {selected:view, label:'코멘트 판', onChange:look}).element;
    if (me && rights.create && view !== 'new') line.append(button('+ 새 판', {small:true, className:'button-quiet', onClick:() => look('new')}));
    picks.replaceChildren(line);
    picks.hidden = !sets.length;
  }
  function look(next) {
    if (writing.freeCompose()) {
      view = next;
      hidePicker();
      for (const place of places) { if (place.text) paint(place); else if (place.ask && place.position !== null) place.list(); }
      drawLost();
      drawSide();
    }
    drawPicks();
    picks.querySelector('[aria-pressed="true"]')?.focus({preventScroll:true});
  }

  // ---- 코멘트 하나와 그 답글
  // 전체를 볼 때는 어느 판의 것인지 보인다.
  function setTag(comment) {
    const set = !view && sets.find(one => one.id === comment.comment_set_id);
    return set ? numberOf(set) : '';
  }
  // 글이 바뀌기 전에 남긴 것이면 그때의 버전 id
  const oldVersion = comment => { const at = versions.indexOf(comment.draft_version_id); return at >= 0 && at < versions.length - 1 ? versions[at] : null; };
  // 답글들, 쓰는 중인 답글, 버튼 줄. 코멘트 상자와 질문의 답이 같이 쓴다.
  function threadFoot(place, comment) {
    const nodes = comment.replies.map(reply => {
      const row = el('div', null, 'note-reply');
      row.append(byline(reply), el('p', reply.content, 'note-text'));
      return row;
    });
    if (writing.now?.replyTo === comment.id) return [...nodes, writing.now.element];
    const acts = el('div', null, 'note-acts');
    const act = (name, run) => {
      const node = el('button', name, 'note-act');
      node.type = 'button';
      node.addEventListener('click', run);
      acts.append(node);
    };
    if (rights.create) act('답글', () => writing.startReply(place, comment.id));
    if (rights.create && !place.ask) threadAction(client, {comment, me:me?.key, writer:post.writer, notice, act});
    const old = oldVersion(comment);
    if ((comment.lost || place.position === null) && old) act('그때 글 보기', () => void showVersion(place, comment, old));
    return acts.childNodes.length ? [...nodes, acts] : nodes;
  }
  function commentCard(place, comment, {withQuote} = {}) {
    const card = noteBox('article', 'note-card', comment.id);
    card.dataset.comment = comment.id;
    card.append(byline(comment, setTag(comment)));
    // 글에서 지워진 문구는 줄을 그어 남긴다.
    if (comment.quote && (withQuote || comment.lost)) card.append(el(comment.lost ? 'del' : 'q', comment.quote, 'note-quote'));
    card.append(el('p', comment.content, 'note-text'), ...threadFoot(place, comment));
    return card;
  }
  async function showVersion(place, comment, id) {
    notice.busy('불러오는 중…');
    const box = await openVersion(client, {id, comment, content:place.content, markdown, queries, entities:catalog.map});
    if (disposed) box?.close();
    else if (box) notice.clear();
    else notice.bad('그때 글을 열지 못했어요. 다시 눌러 주세요.');
  }
  // 이 자리의 코멘트가 보이는 곳을 모두 다시 그린다.
  function redraw(place) {
    if (place.text) paint(place);
    else place.list?.();
    drawSide();
    if (writing.sheet?.place === place) writing.sheet.list();
  }

  // ---- 저장. replyTo: 답글이면 그 위 코멘트의 id
  async function save(place, anchor, content, replyTo) {
    const words = content.trim();
    if (!words) return null;
    notice.busy('저장 중…');
    let made = null;
    if (!replyTo && view === 'new') {
      // 새 판은 첫 코멘트를 저장할 때 만든다. 만들어만 두고 비어 있는 판이 남지 않는다.
      made = await client.schema('blog').from('comment_sets').insert({draft_id:post.id}).select('id').single();
      if (disposed) return null;
      if (made.data) {
        sets.push({id:made.data.id, writer:me.key, name:me.name});
        if (view === 'new') view = made.data.id;
        drawPicks();
      }
    }
    const into = made?.data?.id ?? view;
    const {data, error} = made?.error ? made : await client.schema('blog').from('comments')
      .insert(replyTo ? {reply_to:replyTo, content:words} : {paragraph_id:place.id, ...(anchor ?? {}), content:words, ...(into && {comment_set_id:into})}).select(fields).single();
    if (disposed) return null;
    if (error || !data) {
      notice.bad(error?.code === '42501' || error?.code === '23503' ? '그 사이에 글이 바뀌었어요. 글을 다시 열어 주세요.' : '저장하지 못했어요. 쓰던 글은 그대로 있어요.');
      return null;
    }
    place.comments.push(data);
    // 판이 없던 글의 첫 코멘트: 저장하면서 #1이 생겼다.
    if (me && !sets.some(set => set.id === data.comment_set_id)) { sets.push({id:data.comment_set_id, writer:me.key, name:me.name}); drawPicks(); }
    if (post?.publications?.comments_public) { post = {...post, changed:true}; drawStatus(); }
    notice.ok('저장했어요.');
    return data;
  }

  // ---- 문단과 밑줄
  function paint(place) {
    place.text.innerHTML = markdown.render(place.content, env);
    mountBlocks(place.text, popup);
    drawLinks(place.text, id => linked.get(id));
    for (const link of place.text.querySelectorAll('a:not([data-post])')) { link.target = '_blank'; link.rel = 'noopener noreferrer'; }
    const words = place.text.textContent;
    const mark = (anchor, id) => {
      const at = findQuote(words, anchor);
      if (at < 0) return false;
      wrapText(place.text, at, at + anchor.quote.length, () => {
        const node = el('mark', null, 'reader-mark');
        if (id) node.dataset.comment = id; else node.dataset.fresh = '';
        return node;
      });
      return true;
    };
    for (const comment of shown(place)) comment.lost = Boolean(comment.quote) && !mark(comment, comment.id);
    if (writing.now?.place === place && writing.now.anchor) mark(writing.now.anchor);
    const count = shown(place).length;
    place.button.hidden = !writable() && !count;
    place.button.toggleAttribute('data-read', !writable());
    place.button.replaceChildren(el('span', '+', 'reader-plus'), el('span', count ? String(count) : '', 'reader-count'));
    place.button.setAttribute('aria-label', writable() ? '이 문단에 코멘트 쓰기' + (count ? ` (${count}개 있음)` : '') : `코멘트 ${count}개`);
  }
  function paragraph(place) {
    const row = el('div', null, 'reader-para');
    row.dataset.id = place.id;
    place.row = row;
    if (place.ask) {
      row.append(askElement(place, {writable, answersOf, save}));
      return row;
    }
    place.text = el('div', null, 'reader-para-text');
    place.button = el('button', null, 'reader-add');
    place.button.type = 'button';
    place.button.addEventListener('click', () => writing.start(place, null));
    row.append(place.text, place.button);
    paint(place);
    return row;
  }

  // ---- 질문 칸
  function answerElement(place, comment) {
    const answer = el('div', null, 'ask-answer');
    answer.dataset.comment = comment.id;
    answer.append(byline(comment, setTag(comment)), el('p', comment.content, 'ask-text'), ...threadFoot(place, comment));
    return answer;
  }
  const answersOf = place => threads(shown(place)).map(comment => answerElement(place, comment));

  // ---- 코멘트 쓰기: 넓으면 오른쪽 칸, 좁으면 팝업
  const writing = mountCompose({notice, shown, writable, narrow, save, commentCard, paint, drawSide, redraw, layout, point, hidePicker});

  // ---- 오른쪽 칸
  function drawSide() {
    if (!side) return;
    const cards = [];
    for (const place of places) {
      if (place.position === null || place.ask) continue;
      const group = threads(shown(place)).map(comment => ({comment, at:comment.quote && !comment.lost ? findQuote(place.text.textContent, comment) : -1, node:commentCard(place, comment)}));
      const compose = writing.now;
      if (compose?.place === place && !compose.replyTo) group.push({at:compose.anchor ? findQuote(place.text.textContent, compose.anchor) : -1, node:compose.element, fresh:true});
      group.sort((a, b) => a.at - b.at || Number(Boolean(a.fresh)) - Number(Boolean(b.fresh)) || new Date(a.comment?.created_at) - new Date(b.comment?.created_at));
      for (const item of group) { item.node.place = place; cards.push(item.node); }
    }
    side.replaceChildren(...cards);
    layout();
    road.refresh();
  }
  function layout() {
    if (!side || element.hidden || narrow()) return;
    const base = side.getBoundingClientRect().top;
    const cards = [...side.children];
    const tops = stackCards(cards.map(node => {
      const id = node.dataset.comment;
      const target = node.place.text.querySelector(id ? `mark[data-comment="${id}"]` : 'mark[data-fresh]') ?? node.place.row;
      return {top:Math.max(0, target.getBoundingClientRect().top - base), height:node.offsetHeight};
    }));
    cards.forEach((node, i) => { node.style.top = tops[i] + 'px'; });
    side.style.minHeight = cards.length ? tops.at(-1) + cards.at(-1).offsetHeight + 'px' : '';
  }

  // 코멘트 하나를 짚는다: 카드와 글 속 밑줄이 같이 밝아진다.
  const nodesOf = id => element.querySelectorAll(`[data-comment="${id}"]`);
  // 답글이면 그 위 코멘트를 짚는다.
  const rootOf = id => places.flatMap(place => place.comments).find(comment => comment.id === id)?.reply_to ?? id;
  function light(id) {
    for (const node of element.querySelectorAll('[data-lit]')) node.removeAttribute('data-lit');
    if (!id) return;
    for (const node of nodesOf(id)) node.setAttribute('data-lit', '');
    // 문단 전체에 남긴 코멘트는 밑줄이 없어 문단을 밝힌다.
    const place = places.find(item => item.comments.some(comment => comment.id === id && !comment.quote));
    if (place && !place.ask) place.row?.setAttribute('data-lit', '');
  }
  function point(any) {
    const id = rootOf(any);
    light(id);
    const place = places.find(item => item.comments.some(comment => comment.id === id));
    const target = [...nodesOf(id)].find(node => node.getClientRects().length) ?? place?.row;
    if (!target?.scrollIntoView) return;
    const {top, bottom} = target.getBoundingClientRect();
    if (top < 80 || bottom > innerHeight) target.scrollIntoView({block:'center'});
  }
  card.addEventListener('pointerover', event => {
    if (event.pointerType === 'mouse') light(event.target.closest('[data-comment]')?.dataset.comment);
  });
  card.addEventListener('pointerleave', () => light(null));
  card.addEventListener('click', event => {
    const mark = event.target.closest('mark[data-comment]');
    if (!mark || event.target.closest('a') || !getSelection()?.isCollapsed) return;
    const place = places.find(item => item.row?.contains(mark));
    if (narrow()) writing.openSheet(place, null); else point(mark.dataset.comment);
  });

  // ---- 글 링크와 백링크: 그 글을 이 자리에 연다. 뒤로 가면 보던 글의 보던 자리다. 새 창으로 여는 누르기는 브라우저에 맡긴다.
  element.addEventListener('click', event => {
    const link = event.target.closest('button.entity-ref[data-entity]');
    if (link) {
      const entity = entities.get(link.dataset.entity);
      if (!entity) return;
      event.preventDefault();
      openedEntity = {entityId: entity.id, tokenIndex: entityButtons(entity.id).indexOf(link)};
      void entityPanel.open(entity, {trigger: link});
      return;
    }
    const postLink = event.target.closest('a[data-post][href]');
    if (!postLink || event.defaultPrevented || event.button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (postLink.dataset.post !== post?.id) void follow(postLink.dataset.post);
  });
  async function follow(id, target) {
    if (dirty() && !await ask('저장하지 않은 내용이 있어요. 닫을까요?', '닫기')) return false;
    return open(id, null, target);
  }

  // ---- 엔티티 문장: 같은 글이면 그 자리로, 다른 글이면 글을 열며 그 참조로 간다.
  function entityButtons(entityId) {
    return [...(text?.querySelectorAll('button.entity-ref[data-entity]') ?? [])].filter(node => node.dataset.entity === entityId);
  }
  let flashTimer = 0;
  function flash(...nodes) {
    const live = nodes.filter(Boolean);
    if (!live.length) return;
    clearTimeout(flashTimer);
    for (const node of live) node.setAttribute('data-target', '');
    flashTimer = setTimeout(() => { for (const node of live) node.removeAttribute('data-target'); }, 1800);
  }
  // target: {entityId, tokenIndex}. scroll: 그 참조를 화면 가운데로 (돌아올 때는 back.js가 보던 자리를 옮긴다)
  function revealEntity(target, {scroll = true} = {}) {
    const buttons = entityButtons(target.entityId);
    const node = buttons[target.tokenIndex] ?? buttons[0];
    if (!node) return false;
    if (scroll) node.scrollIntoView({block: 'center'});
    node.focus({preventScroll: true});
    flash(node, node.closest('.reader-para'));
    return true;
  }
  async function jumpEntity(target) {
    if (!target || !post) return;
    if (target.draftId === post.id) { revealEntity(target); return; }
    const from = post.id, seat = openedEntity;
    if (seat) returnSeats.set(from, seat);
    await settled();
    if (disposed || post?.id !== from) return;
    const opened = await follow(target.draftId, target);
    if (!opened) {
      returnSeats.delete(from);
      if (post?.id === from && seat) revealEntity(seat, {scroll: false});
    }
  }


  // ---- 열기·닫기
  function render(draft) {
    env = {entities};
    markdown.parse(draft.body, env); // 글 아래쪽에 적은 링크 주소도 문단마다 쓸 수 있게
    const title = el('h2', draft.title, 'reader-title');
    title.tabIndex = -1;
    const meta = el('p', null, 'reader-meta');
    status = el('span');
    when = el('span');
    drawStatus();
    meta.append(status, ' · ');
    if (draft.writers) meta.append(writerName(draft.writers.name, draft.writers.badge), ' · ');
    meta.append(when);
    if (draft.categories?.name) meta.append(' · ' + draft.categories.name);
    readLine = el('p', null, 'reader-read-state');
    text = el('div', null, 'reader-text');
    side = el('aside', null, 'reader-side');
    side.setAttribute('aria-label', '코멘트');
    side.dataset.ready = '';
    const live = places.filter(place => place.position !== null);
    picks = el('div', null, 'reader-sets');
    drawPicks();
    text.append(title, meta, readLine, picks, ...live.map(paragraph));
    if (backlinks.length) text.append(backlinkList(backlinks));
    lostBox = el('section', null, 'reader-gone');
    text.append(lostBox);
    drawLost();
    drawRead();
    const body = el('div', null, 'reader-body');
    body.append(text, side);
    card.replaceChildren(body, road.element);
    observer?.disconnect();
    observer?.observe(text);
    drawSide();
    return title;
  }
  // 문단이 통째로 지워진 코멘트와 답은 글 아래에 그 문단과 함께 남긴다.
  function drawLost() {
    const gone = places.filter(place => place.position === null && shown(place).length);
    lostBox.hidden = !gone.length;
    lostBox.replaceChildren(el('h3', '지금 글에 없는 자리'), ...gone.map(place => {
      const item = place.row = el('div'), list = el('div');
      place.list = () => list.replaceChildren(...threads(shown(place)).map(comment => commentCard(place, comment)));
      place.list();
      item.append(el('del', place.ask?.question ?? brief(place.content), 'note-quote'), list);
      return item;
    }));
  }
  // 공개한 글은 발행한 날짜와 시간, 공개 전이면 마지막으로 고친 날
  function drawStatus() {
    status.replaceChildren(...publicStatus(post, rights.manage && (() => onPublic(post))));
    const at = post.publications?.published_at;
    when.textContent = at ? cardDay(at) + ' ' + postTime(at) : cardDay(post.written);
  }
  // 읽음 상태: 점·체크와 글자. 읽은 뒤 글이 바뀌면 '읽은 뒤 수정됨'을 덧붙인다. 버튼은 지금과 반대를 적는다
  function drawRead() {
    readButton.hidden = !readOk || !post;
    if (post) {
      readButton.textContent = readRow ? '안 읽음으로 표시' : '읽음으로 표시';
      readButton.setAttribute('aria-label', post.title + ' ' + readButton.textContent);
    }
    if (!readLine) return;
    readLine.hidden = false;
    readLine.replaceChildren();
    if (!readOk) { readLine.dataset.state = 'unavailable'; readLine.textContent = '읽음 상태를 불러오지 못했어요.'; return; }
    if (!post) return;
    readLine.dataset.state = readState(post, readRow).kind;
    readLine.append(readBadge(post, readRow));
  }
  async function toggleRead() {
    if (!post || !readOk || readBusy) return;
    const target = post, before = readRow;
    readBusy = true;
    readRow = before ? null : readRowFor(target);
    drawRead();
    try {
      const {error} = readRow ? await saveRead(client, target, readRow.read_at) : await clearRead(client, target.id);
      if (disposed || post?.id !== target.id) return;
      if (error) throw error;
      notice.ok(readRow ? '읽음으로 표시했어요.' : '안 읽음으로 표시했어요.');
    } catch {
      if (!disposed && post?.id === target.id) {
        readRow = before;
        drawRead();
        notice.bad('읽음 상태를 저장하지 못했어요. 다시 눌러 주세요.');
      }
    } finally { readBusy = false; }
  }
  // 못 열면 false
  async function open(draftId, commentId, target) {
    const token = ++request;
    notice.busy('불러오는 중…');
    const [draft, rows, kept, made, writers, login, changed, links, savedRead] = await Promise.all([
      client.schema('blog').from('drafts').select('id,title,categories(name),body,created_at,updated_at,revision,writer,writers!blog_drafts_writer_fkey(name,badge),publications(comments_public,published_at)').eq('author_id', owner).eq('id', draftId).maybeSingle(),
      client.schema('blog').from('draft_paragraphs').select(`id,position,content,saved_by,comments(${fields})`).eq('draft_id', draftId).order('position'),
      client.schema('blog').from('draft_versions').select('id').eq('draft_id', draftId).order('revision'),
      client.schema('blog').from('comment_sets').select('id,writer').eq('draft_id', draftId).order('created_at').order('id'),
      client.schema('blog').from('writers').select('key,name'),
      client.schema('blog').rpc('login_writer'),
      changedPosts(client, draftId),
      catalog.read().then(() => readLinks(client, draftId)), // 백링크 문장에 엔티티 이름이 들어간다. 이름을 못 읽어도 연다
      loadRead(client, draftId), // 읽음 상태를 못 읽어도 글은 연다
    ]);
    if (disposed || token !== request) return false;
    if ([draft, rows, kept, made, writers, login].some(one => one.error) || !changed || !links || !draft.data) {
      notice.bad('글을 열지 못했어요. 새로고침을 눌러 주세요.');
      return false;
    }
    // 본문이 가리키는 엔티티 정보. 읽을 수 없거나 보관한 것은 빠져 '볼 수 없는 참조'로 보인다.
    const refIds = entityIdsIn(draft.data.body ?? '');
    const foundEntities = refIds.length ? await readEntities(client, refIds) : new Map();
    if (disposed || token !== request) return false;
    if (!foundEntities) { notice.bad('글을 열지 못했어요. 새로고침을 눌러 주세요.'); return false; }
    await settled();
    if (disposed || token !== request) return false;
    notice.clear();
    if (!onShow(draftId)) return false;
    readOk = savedRead.ok;
    readRow = savedRead.ok ? savedRead.read : null;
    entityPanel.close();
    writing.drop();
    versions = kept.data.map(version => version.id);
    const names = new Map(writers.data.map(one => [one.key, one.name]));
    sets = made.data.map(set => ({...set, name:names.get(set.writer) ?? ''}));
    me = names.has(login.data) ? {key:login.data, name:names.get(login.data)} : null;
    view = '';
    queries.open(rows.data);
    ({linked, backlinks} = links);
    entities = foundEntities;
    openedEntity = null;
    if (target) returnSeats.delete(draftId);
    edit.hidden = !rights.edits(draft.data.writer);
    post = {id:draftId, writer:draft.data.writer, title:draft.data.title, revision:draft.data.revision, publications:draft.data.publications, written:draft.data.updated_at || draft.data.created_at, changed:changed.has(draftId)};
    places = rows.data.map(row => ({id:row.id, position:row.position, content:row.content, ask:askBlock(row.content),
      comments:[...row.comments].sort((a, b) => new Date(a.created_at) - new Date(b.created_at))}));
    element.hidden = false;
    const title = render(draft.data);
    const back = target ? null : returnSeats.get(draftId);
    if (back) returnSeats.delete(draftId);
    if (target) revealEntity(target);
    else if (back && !revealEntity(back, {scroll: false})) title.focus({preventScroll:true});
    else if (!back && commentId) {
      const place = places.find(item => item.comments.some(one => one.id === commentId));
      if (narrow() && place && !place.ask && place.position !== null) writing.openSheet(place, null);
      point(commentId);
    }
    else if (!back) { title.focus({preventScroll:true}); if (element.getBoundingClientRect().top < 0) element.scrollIntoView({block:'start'}); }
    return true;
  }
  const dirty = () => Boolean(writing.now?.area.value.trim()) || places.some(place => place.area?.value.trim());
  function close() {
    request++;
    entityPanel.close();
    clearTimeout(flashTimer);
    writing.drop();
    places = [];
    text = side = post = status = when = picks = lostBox = null;
    readRow = null; readLine = null; readOk = true;
    sets = [];
    entities = new Map();
    openedEntity = null;
    returnSeats.clear();
    view = '';
    observer?.disconnect();
    hidePicker();
    card.replaceChildren();
    road.refresh();
    element.hidden = true;
  }
  async function leave() {
    if (dirty() && !await ask('저장하지 않은 내용이 있어요. 닫을까요?', '닫기')) return;
    await onBack();
  }
  async function openEditor() {
    if (dirty() && !await ask('저장하지 않은 내용이 있어요. 닫을까요?', '닫기')) return;
    if (post && await onEdit(post.id, edit)) close();
  }
  function setPublic(id, publication) {
    if (post?.id !== id) return;
    post = {...post, publications:publication, changed:false};
    drawStatus();
  }
  return {element, open, close, dirty, setPublic, back:leave, leave() { request++; entityPanel.close(); writing.closeSheet(); hidePicker(); },
    dispose() { disposed = true; select.dispose(); writing.closeSheet(); close(); road.dispose(); }};
}
