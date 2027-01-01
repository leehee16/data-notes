// 글 읽기: 왼쪽은 글, 오른쪽은 같은 높이의 코멘트, 맨 끝은 길(post-road.js). 글 속 질문 칸에는 그 자리에서 답을 쓴다.
// 좁은 화면은 코멘트 칸을 접고, 문단 옆 숫자를 누르면 팝업으로 연다.
import { button, el } from '../../design/ui.js';
import { ask, popup } from '../../design/popup.js';
import { createNotice } from '../../design/notice.js';
import { cardDay, postTime } from '../../design/card-day.js';
import { writerName } from '../../design/badges.js';
import { tagMark } from '../../design/tag.js';
import { createMarkdown } from './markdown.js';
import { mountBlocks } from '../../shared/post/blocks-view.js';
import { wrapText } from '../../shared/post/mark-text.js';
import { mountRoad } from '../../shared/post/post-road.js';
import { roadFor } from '../../shared/post/road-logic.js';
import { changedPosts, publicStatus } from './public-picker.js';
import { settled } from '../../back.js';
import { openVersion } from './old-version.js';
import { askBlock, findQuote, brief, oldVersionId, stackCards, threads } from '../../shared/post/comment-logic.js';
import { drawLinks } from '../../shared/post/post-link.js';
import { browserDetails } from '../../shared/browser-details.js';
import { linkSpot, paragraphAt, probeId, probeName } from './select-logic.js';
import { askElement } from './reader-ask.js';
import { mountCompose } from './reader-compose.js';
import { backlinkList, readLinks } from './reader-links.js';
import { byline, noteBox } from './reader-parts.js';
import { wholeSection } from './reader-whole.js';
import { mountSelect } from './reader-select.js';
import { createEntityPanel } from './entity-panel.js';
import { readEntities } from './entity-context.js';
import { entityIdsIn, entityRef, entityTokenPositions } from '../../shared/post/entity-ref.js';
import { readBadge } from './draft-read-view.js';
import { readRowFor, readState } from './read-logic.js';
import { loadRead, saveRead, clearRead } from './draft-reads.js';

const fields = 'id,writer,quote,before_text,after_text,content,created_at,reply_to,reply_quote,draft_version_id,writers(name,badge)';
const clipLimit = 32 * 1024; // 클립보드 화면과 같은 글 한 항목의 크기

// onShow(글 id): 글을 보이기 바로 전. false면 열지 않는다. onBack(): 목록으로
// rights: 이 계정이 할 수 있는 것(rights.js). onEdit(글 id, 누른 버튼): 편집을 연다. 열었으면 true. onPublic(글): 공개 팝업을 연다
// canClip: 고른 글자를 클립보드에 담을 수 있는 계정(작업공간 주인)인지
export function mountReader(client, owner, {rights, queries, catalog, onShow, onBack, onEdit, onPublic, worklogHref = null, canClip = false}) {
  const element = el('section', null, 'reader');
  element.hidden = true;
  element.setAttribute('aria-label', '글 읽기');
  const notice = createNotice(element);
  const markdown = createMarkdown();
  const top = el('div', null, 'reader-top');
  const readToggleButton = () => {
    const node = button('읽음으로 표시', {onClick:() => void toggleRead()});
    node.classList.add('reader-read-toggle');
    return node;
  };
  const readButtons = [readToggleButton(), readToggleButton()]; // 글 위와 맨 밑
  const publishButton = () => button('공개', {primary:true, onClick:() => onPublic(post)});
  const edit = button('편집', {onClick:() => void openEditor()});
  top.append(button('목록으로', {onClick:() => void leave()}), readButtons[0], edit);
  if (rights.manage) top.append(publishButton());
  // 다 읽은 자리에서도 읽음 표시와 공개를 한다
  const bottom = el('div', null, 'reader-bottom');
  bottom.append(readButtons[1]);
  if (rights.manage) bottom.append(publishButton());
  const card = el('div', null, 'ui-card ui-card-flat reader-card');
  // 글자 고르기 → 말풍선(답글, 클립보드, 엔티티)
  const select = mountSelect({element, sheet:() => writing.sheet?.element ?? null, isOpen:() => Boolean(text), places:() => places,
    can:{write:() => writable(), clip:canClip, entity:rights.create},
    on:{reply:picked => replyTo(picked), clip:picked => void clip(picked), entity:picked => void makeEntity(picked)}});
  const {picker, hidePicker} = select;
  const entityPanel = createEntityPanel({client, worklogHref, onJump:target => { void jumpEntity(target); }});
  element.append(top, card, bottom, picker);

  let versions = []; // 이 글의 버전 id를 오래된 것부터
  let lostBox = null; // 지금 글에 없는 자리
  let whole = null; // 글 전체에 남긴 코멘트 {whole, comments, row, list, area}
  let post = null, status = null, when = null; // 지금 읽는 글과, 그 글의 공개 상태와 날짜가 놓인 자리
  let readRow = null, readOk = true, readLine = null; // 내 읽음 줄, 읽음 상태를 쓸 수 있는지, 상태를 적을 자리
  const readBusy = new Set(); // 읽음 저장 중인 글 번호. 다른 글의 버튼은 막지 않는다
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
    const notes = place => place.ask ? 0 : place.comments.length;
    return {...roadFor(live.map(place => place.content), live.reduce((sum, place) => sum + notes(place), 0)), text,
      places:live.map(place => ({node:place.row, notes:notes(place)}))};
  }});

  // ---- 코멘트
  // comment_sets는 DB 호환용으로만 남긴다. 화면에서 판을 고르거나 새로 만들지 않고, 저장하면 트리거가 자동 기록한다.
  const writable = () => rights.create;

  // ---- 코멘트 하나와 그 답글
  const oldVersion = comment => oldVersionId(versions, comment);
  // 답글들, 쓰는 중인 답글, 버튼 줄. 코멘트 상자와 질문의 답이 같이 쓴다.
  function threadFoot(place, comment) {
    const nodes = comment.replies.map(reply => {
      const row = el('div', null, 'note-reply');
      row.append(byline(reply), ...reply.reply_quote ? [el('q', reply.reply_quote, 'note-quote')] : [], el('p', reply.content, 'note-text'));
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
    const old = !place.whole && oldVersion(comment);
    if (old) act('그때 글 보기', () => void showVersion(place, comment, old));
    return acts.childNodes.length ? [...nodes, acts] : nodes;
  }
  function commentCard(place, comment, {withQuote} = {}) {
    const card = noteBox('article', 'note-card', comment.id);
    card.dataset.comment = comment.id;
    card.append(byline(comment));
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

  // ---- 저장. replyTo: 답글이면 그 위 코멘트의 id. replyQuote: 답글이 받은 문구
  async function save(place, anchor, content, replyTo, replyQuote) {
    const words = content.trim();
    if (!words) return null;
    notice.busy('저장 중…');
    // comment_set_id와 draft_version_id는 보내지 않는다. DB 트리거가 기존 판 호환과 남길 때의 버전을 자동 기록한다.
    const {data, error} = await client.schema('blog').from('comments')
      .insert(replyTo ? {reply_to:replyTo, content:words, ...(replyQuote && {reply_quote:replyQuote})} : place.whole ? {draft_id:post.id, content:words} : {paragraph_id:place.id, ...(anchor ?? {}), content:words}).select(fields).single();
    if (disposed) return null;
    if (error || !data) {
      notice.bad(error?.code === '42501' || error?.code === '23503' ? '그 사이에 글이 바뀌었어요. 글을 다시 열어 주세요.' : '저장하지 못했어요. 쓰던 글은 그대로 있어요.');
      return null;
    }
    place.comments.push(data);
    // 글 전체 코멘트는 공개에 싣지 않으므로 '바뀜'이 아니다.
    if (!place.whole && post?.publications?.comments_public) { post = {...post, changed:true}; drawStatus(); }
    notice.ok('저장했어요.');
    return data;
  }

  // ---- 고른 글자로 만들기
  // 본문의 글자면 그 문구에 코멘트, 코멘트 글의 글자면 그 코멘트의 답글
  function replyTo({body, comment}) {
    if (body) { writing.start(body.place, body.anchor); return; }
    const place = seats().find(one => one.comments.some(item => item.id === comment.id));
    if (!place) return;
    getSelection()?.removeAllRanges();
    writing.startReply(place, comment.id, comment.quote);
  }
  async function clip({text:words}) {
    getSelection()?.removeAllRanges();
    if (new TextEncoder().encode(words).length > clipLimit) { notice.bad('글이 너무 길어요. 나눠서 담아 주세요.'); return; }
    notice.busy('저장 중…');
    const {error} = await client.schema('clipboard').from('items').insert({content:words, ...browserDetails()});
    if (disposed) return;
    if (error) notice.bad('저장하지 못했어요. 다시 눌러 주세요.');
    else notice.ok('클립보드에 저장했어요.');
  }
  // 고른 본문 글자를 참조로 바꿀 자리. 이 글을 고칠 수 없거나 원문에서 자리를 못 찾으면 null
  function spotFor({place, start, end, block, inside}) {
    if (block || !inside || !rights.edits(post.writer)) return null;
    const probe = el('div');
    const render = source => {
      probe.innerHTML = markdown.render(source, {...env, entities:new Map([...entities, [probeId, {name:probeName}]])});
      drawLinks(probe, id => linked.get(id));
      return probe.textContent;
    };
    const live = places.filter(one => one.position !== null);
    const at = paragraphAt(post.body, live.map(one => one.content), live.indexOf(place));
    const spot = at < 0 ? null : linkSpot({source:place.content, shown:place.text.textContent, start, end, render});
    return spot && {draftId:post.id, body:post.body, place, from:at + spot.from, to:at + spot.to, offset:spot.from};
  }
  async function makeEntity(picked) {
    const spot = picked.body ? spotFor(picked.body) : null;
    // 본문을 이으면 글을 다시 그리므로, 쓰던 코멘트가 있으면 먼저 끝낸다.
    if (spot && dirty()) { notice.info('쓰던 코멘트를 먼저 저장하거나 취소해 주세요.'); return; }
    getSelection()?.removeAllRanges();
    await catalog.ready;
    const known = new Set(catalog.map.keys());
    const entity = await catalog.register(picked.name);
    if (!entity || disposed) return;
    // 창을 연 사이에 글을 다시 열었거나 다른 글이면 자리가 달라져 잇지 않는다.
    if (spot && post?.id === spot.draftId && post.body === spot.body) { await linkEntity(spot, entity); return; }
    const done = known.has(entity.id) ? '이미 있는 엔티티예요.' : '엔티티를 등록했어요.';
    notice.ok(picked.body ? done + ' 본문 글자는 그대로예요.' : done);
  }
  async function linkEntity({draftId, place, from, to, offset}, entity) {
    const body = post.body.slice(0, from) + entityRef(entity.id) + post.body.slice(to);
    notice.busy('저장 중…');
    const {data, error} = await client.schema('blog').from('drafts').update({body, revision:post.revision + 1})
      .eq('author_id', owner).eq('id', draftId).eq('revision', post.revision).select('revision').maybeSingle();
    if (disposed || post?.id !== draftId) return;
    if (error || !data) {
      notice.bad(error ? '저장하지 못했어요. 다시 눌러 주세요.' : '그 사이에 글이 바뀌었어요. 글을 다시 열어 주세요.');
      return;
    }
    // 다시 열고 방금 이은 참조로 간다.
    const live = places.filter(one => one.position !== null);
    const tokenIndex = live.slice(0, live.indexOf(place)).reduce((sum, one) => sum + entityTokenPositions(one.content, entity.id).length, 0)
      + entityTokenPositions(place.content, entity.id).filter(position => position < offset).length;
    if (await open(draftId, null, {entityId:entity.id, tokenIndex})) notice.ok('본문에 이었어요.');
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
    for (const comment of place.comments) comment.lost = Boolean(comment.quote) && !mark(comment, comment.id);
    if (writing.now?.place === place && writing.now.anchor) mark(writing.now.anchor);
    const count = place.comments.length;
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
    answer.append(byline(comment), el('p', comment.content, 'ask-text'), ...threadFoot(place, comment));
    return answer;
  }
  const answersOf = place => threads(place.comments).map(comment => answerElement(place, comment));

  // ---- 코멘트 쓰기: 넓으면 오른쪽 칸, 좁으면 팝업
  const writing = mountCompose({notice, writable, narrow, save, commentCard, paint, drawSide, redraw, layout, point, hidePicker});

  // ---- 오른쪽 칸
  function drawSide() {
    if (!side) return;
    const cards = [];
    for (const place of places) {
      if (place.position === null || place.ask) continue;
      const group = threads(place.comments).map(comment => ({comment, at:comment.quote && !comment.lost ? findQuote(place.text.textContent, comment) : -1, node:commentCard(place, comment)}));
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
  // 코멘트가 놓인 곳: 문단들과 글 전체 자리
  const seats = () => whole ? [...places, whole] : places;
  // 답글이면 그 위 코멘트를 짚는다.
  const rootOf = id => seats().flatMap(place => place.comments).find(comment => comment.id === id)?.reply_to ?? id;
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
    const place = seats().find(item => item.comments.some(comment => comment.id === id));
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
    // 글에 적은 태그를 적은 순서대로 모두. 없으면 줄을 두지 않는다
    const tags = el('div', null, 'ui-tags reader-tags');
    tags.append(...(draft.topics ?? []).map(name => tagMark(name)));
    text.append(title, meta, ...draft.topics?.length ? [tags] : [], readLine, ...live.map(paragraph));
    if (backlinks.length) text.append(backlinkList(backlinks));
    lostBox = el('section', null, 'reader-gone');
    text.append(lostBox);
    drawLost();
    whole.row = wholeSection(whole, {writable, commentCard, save, redraw});
    text.append(whole.row);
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
    const gone = places.filter(place => place.position === null && place.comments.length);
    lostBox.hidden = !gone.length;
    lostBox.replaceChildren(el('h3', '지금 글에 없는 자리'), ...gone.map(place => {
      const item = place.row = el('div'), list = el('div');
      place.list = () => list.replaceChildren(...threads(place.comments).map(comment => commentCard(place, comment)));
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
    for (const node of readButtons) {
      node.hidden = !readOk || !post;
      node.disabled = !post || readBusy.has(post.id);
      if (!post) continue;
      node.textContent = readRow ? '안 읽음으로 표시' : '읽음으로 표시';
      node.setAttribute('aria-label', post.title + ' ' + node.textContent);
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
    if (!post || !readOk || readBusy.has(post.id)) return;
    const target = post, before = readRow, token = request;
    const next = before ? null : readRowFor(target);
    readBusy.add(target.id);
    readRow = next;
    drawRead();
    try {
      const {error} = next ? await saveRead(client, target, next.read_at) : await clearRead(client, target.id);
      if (disposed || token !== request || post?.id !== target.id) return;
      if (error) throw error;
      notice.ok(next ? '읽음으로 표시했어요.' : '안 읽음으로 표시했어요.');
    } catch {
      if (!disposed && token === request && post?.id === target.id) {
        readRow = before;
        drawRead();
        notice.bad('읽음 상태를 저장하지 못했어요. 다시 눌러 주세요.');
      }
    } finally {
      readBusy.delete(target.id);
      if (!disposed) drawRead();
    }
  }
  // 못 열면 false
  async function open(draftId, commentId, target) {
    const token = ++request;
    notice.busy('불러오는 중…');
    const [draft, rows, kept, changed, links, savedRead, general] = await Promise.all([
      client.schema('blog').from('drafts').select('id,title,categories(name),topics,body,created_at,updated_at,revision,writer,writers!blog_drafts_writer_fkey(name,badge),publications(comments_public,published_at)').eq('author_id', owner).eq('id', draftId).maybeSingle(),
      client.schema('blog').from('draft_paragraphs').select(`id,position,content,saved_by,comments(${fields})`).eq('draft_id', draftId).order('position'),
      client.schema('blog').from('draft_versions').select('id').eq('draft_id', draftId).order('revision'),
      changedPosts(client, draftId),
      catalog.read().then(() => readLinks(client, draftId)), // 백링크 문장에 엔티티 이름이 들어간다. 이름을 못 읽어도 연다
      loadRead(client, draftId), // 읽음 상태를 못 읽어도 글은 연다
      client.schema('blog').from('comments').select(fields).eq('draft_id', draftId).is('paragraph_id', null).order('created_at'), // 글 전체 코멘트. 못 읽어도 글은 연다
    ]);
    if (disposed || token !== request) return false;
    if ([draft, rows, kept].some(one => one.error) || !changed || !links || !draft.data) {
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
    queries.open(rows.data);
    ({linked, backlinks} = links);
    entities = foundEntities;
    openedEntity = null;
    if (target) returnSeats.delete(draftId);
    edit.hidden = !rights.edits(draft.data.writer);
    post = {id:draftId, writer:draft.data.writer, title:draft.data.title, body:draft.data.body ?? '', revision:draft.data.revision, publications:draft.data.publications, written:draft.data.updated_at || draft.data.created_at, changed:changed.has(draftId)};
    places = rows.data.map(row => ({id:row.id, position:row.position, content:row.content, ask:askBlock(row.content),
      comments:[...row.comments].sort((a, b) => new Date(a.created_at) - new Date(b.created_at))}));
    whole = {whole:true, position:null, failed:Boolean(general.error), comments:[...general.data ?? []]};
    element.hidden = false;
    const title = render(draft.data);
    const back = target ? null : returnSeats.get(draftId);
    if (back) returnSeats.delete(draftId);
    if (target) revealEntity(target);
    else if (back && !revealEntity(back, {scroll: false})) title.focus({preventScroll:true});
    else if (!back && commentId) {
      const place = seats().find(item => item.comments.some(one => one.id === commentId));
      if (narrow() && place && !place.ask && place.position !== null) writing.openSheet(place, null);
      point(commentId);
    }
    else if (!back) { title.focus({preventScroll:true}); if (element.getBoundingClientRect().top < 0) element.scrollIntoView({block:'start'}); }
    return true;
  }
  const dirty = () => Boolean(writing.now?.area.value.trim()) || seats().some(place => place.area?.value.trim());
  function close() {
    request++;
    entityPanel.close();
    clearTimeout(flashTimer);
    writing.drop();
    places = [];
    text = side = post = status = when = lostBox = whole = null;
    readRow = null; readLine = null; readOk = true;
    entities = new Map();
    openedEntity = null;
    returnSeats.clear();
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
