// 글 읽기: 왼쪽은 글, 오른쪽은 같은 높이의 코멘트, 맨 끝은 길(post-road.js). 글 속 질문 칸에는 그 자리에서 답을 쓴다.
// 좁은 화면은 코멘트 칸을 접고, 문단 옆 숫자를 누르면 팝업으로 연다.
import { button, el } from '../../design/ui.js';
import { ask, popup } from '../../design/popup.js';
import { createNotice } from '../../design/notice.js';
import { cardDay, postTime } from '../../design/card-day.js';
import { writerName } from '../../design/badges.js';
import { handBox, handCard } from '../../design/hand-card.js';
import { createMarkdown } from './markdown.js';
import { mountBlocks } from './blocks-view.js';
import { wrapText } from './mark-text.js';
import { mountRoad } from './post-road.js';
import { roadFor } from './road-logic.js';
import { changedPosts, publicStatus } from './public-picker.js';
import { settled } from '../../back.js';
import { openVersion } from './old-version.js';
import { anchorAt, askBlock, findQuote, brief, stackCards, stamp, threads } from './comment-logic.js';

const fields = 'id,quote,before_text,after_text,content,created_at,reply_to,draft_version_id,writers(name,badge)';

const grow = area => { area.style.height = 'auto'; if (area.scrollHeight) area.style.height = area.scrollHeight + 'px'; };
function textarea(label, className) {
  const area = el('textarea', null, className);
  area.rows = 1;
  area.setAttribute('aria-label', label);
  return area;
}
// Ctrl(⌘)+Enter로 저장
const saveKey = (area, run) => area.addEventListener('keydown', event => {
  if (event.key !== 'Enter' || !(event.ctrlKey || event.metaKey) || event.isComposing) return;
  event.preventDefault();
  run();
});

// 누가 언제. tag: 지난 버전에 남긴 것이면 '버전 1'
function byline(comment, tag) {
  const line = el('p', null, 'note-by');
  const time = el('time', stamp(comment.created_at));
  time.dateTime = comment.created_at;
  if (comment.writers) line.append(writerName(comment.writers.name, comment.writers.badge));
  line.append(time);
  if (tag) line.append(el('span', tag, 'ui-tag'));
  return line;
}
// 손그림 테두리를 두른 상자
function noteBox(tag, className, id) {
  const box = el(tag, null, className);
  box.innerHTML = `<svg class="hand-shape note-shape" viewBox="${handBox}" preserveAspectRatio="none" aria-hidden="true" focusable="false"><path d="${handCard(id)}"/></svg>`;
  return box;
}

// onShow(글 id): 글을 보이기 바로 전. false면 열지 않는다. onBack(): 목록으로
// rights: 이 계정이 할 수 있는 것(rights.js). onEdit(글 id, 누른 버튼): 편집을 연다. 열었으면 true. onPublic(글): 공개 팝업을 연다
export function mountReader(client, owner, {rights, queries, onShow, onBack, onEdit, onPublic}) {
  const element = el('section', null, 'reader');
  element.hidden = true;
  element.setAttribute('aria-label', '글 읽기');
  const notice = createNotice(element);
  const markdown = createMarkdown();
  const top = el('div', null, 'reader-top');
  const edit = button('편집', {onClick:() => void openEditor()});
  top.append(button('목록으로', {onClick:() => void leave()}), edit);
  if (rights.manage) top.append(button('공개', {primary:true, onClick:() => onPublic(post)}));
  const card = el('div', null, 'ui-card reader-card');
  const picker = button('코멘트', {small:true, className:'reader-pick'});
  picker.hidden = true;
  element.append(top, card, picker);

  let versions = []; // 이 글의 버전 id. 놓인 순서가 버전 1, 2
  let post = null, status = null, when = null; // 지금 읽는 글과, 그 글의 공개 상태와 날짜가 놓인 자리
  let request = 0, disposed = false, places = [], text = null, side = null, compose = null, picked = null, sheet = null;
  let env = {};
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

  // ---- 코멘트 하나와 그 답글
  const versionOf = comment => versions.indexOf(comment.draft_version_id) + 1;
  const tagOf = comment => { const number = versionOf(comment); return number && number < versions.length ? `버전 ${number}` : ''; };
  // 답글들, 쓰는 중인 답글, 버튼 줄. 코멘트 상자와 질문의 답이 같이 쓴다.
  function threadFoot(place, comment) {
    const nodes = comment.replies.map(reply => {
      const row = el('div', null, 'note-reply');
      row.append(byline(reply, tagOf(reply)), el('p', reply.content, 'note-text'));
      return row;
    });
    if (compose?.replyTo === comment.id) return [...nodes, compose.element];
    const acts = el('div', null, 'note-acts');
    const act = (name, run) => {
      const node = el('button', name, 'note-act');
      node.type = 'button';
      node.addEventListener('click', run);
      acts.append(node);
    };
    if (rights.create) act('답글', () => startReply(place, comment.id));
    const number = versionOf(comment);
    if ((comment.lost || place.position === null) && tagOf(comment)) act(`버전 ${number}에서 보기`, () => void showVersion(place, comment, number));
    return acts.childNodes.length ? [...nodes, acts] : nodes;
  }
  function commentCard(place, comment, {withQuote} = {}) {
    const card = noteBox('article', 'note-card', comment.id);
    card.dataset.comment = comment.id;
    card.append(byline(comment, tagOf(comment)));
    // 글에서 지워진 문구는 줄을 그어 남긴다.
    if (comment.quote && (withQuote || comment.lost)) card.append(el(comment.lost ? 'del' : 'q', comment.quote, 'note-quote'));
    card.append(el('p', comment.content, 'note-text'), ...threadFoot(place, comment));
    return card;
  }
  async function showVersion(place, comment, number) {
    notice.busy('불러오는 중…');
    const box = await openVersion(client, {version:{id:versions[number - 1], number}, comment, content:place.content, markdown, queries});
    if (disposed) box?.close();
    else if (box) notice.clear();
    else notice.bad('버전을 열지 못했어요. 다시 눌러 주세요.');
  }
  // 이 자리의 코멘트가 보이는 곳을 모두 다시 그린다.
  function redraw(place) {
    if (place.text) paint(place);
    else place.list?.();
    drawSide();
    if (sheet?.place === place) sheet.list();
  }

  // ---- 저장. replyTo: 답글이면 그 위 코멘트의 id
  async function save(place, anchor, content, replyTo) {
    const words = content.trim();
    if (!words) return null;
    notice.busy('저장 중…');
    const {data, error} = await client.schema('blog').from('comments')
      .insert(replyTo ? {reply_to:replyTo, content:words} : {paragraph_id:place.id, ...(anchor ?? {}), content:words}).select(fields).single();
    if (disposed) return null;
    if (error || !data) {
      notice.bad(error?.code === '42501' || error?.code === '23503' ? '그 사이에 글이 바뀌었어요. 글을 다시 열어 주세요.' : '저장하지 못했어요. 쓰던 글은 그대로 있어요.');
      return null;
    }
    place.comments.push(data);
    if (post?.publications?.comments_public) { post = {...post, changed:true}; drawStatus(); }
    notice.ok('저장했어요.');
    return data;
  }

  // ---- 문단과 밑줄
  function paint(place) {
    place.text.innerHTML = markdown.render(place.content, env);
    mountBlocks(place.text, popup);
    for (const link of place.text.querySelectorAll('a')) { link.target = '_blank'; link.rel = 'noopener noreferrer'; }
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
    if (compose?.place === place && compose.anchor) mark(compose.anchor);
    const count = place.comments.length;
    place.button.replaceChildren(el('span', '+', 'reader-plus'), el('span', count ? String(count) : '', 'reader-count'));
    place.button.setAttribute('aria-label', '이 문단에 코멘트 쓰기' + (count ? ` (${count}개 있음)` : ''));
  }
  function paragraph(place) {
    const row = el('div', null, 'reader-para');
    row.dataset.id = place.id;
    place.row = row;
    if (place.ask) {
      row.append(askElement(place));
      return row;
    }
    place.text = el('div', null, 'reader-para-text');
    place.button = el('button', null, 'reader-add');
    place.button.type = 'button';
    place.button.addEventListener('click', () => start(place, null));
    row.append(place.text, place.button);
    paint(place);
    return row;
  }

  // ---- 질문 칸
  function answerElement(place, comment) {
    const answer = el('div', null, 'ask-answer');
    answer.dataset.comment = comment.id;
    answer.append(byline(comment, tagOf(comment)), el('p', comment.content, 'ask-text'), ...threadFoot(place, comment));
    return answer;
  }
  function askElement(place) {
    const box = el('div', null, 'ask');
    const answers = el('div', null, 'ask-answers');
    place.list = () => answers.replaceChildren(...threads(place.comments).map(comment => answerElement(place, comment)));
    place.list();
    const pen = el('div', null, 'ask-line');
    const area = place.area = textarea(place.ask.question + ' 답', 'ask-pen');
    const submit = button('저장', {small:true});
    submit.hidden = true;
    const run = async () => {
      if (submit.disabled || !area.value.trim()) return;
      submit.disabled = true;
      const saved = await save(place, null, area.value);
      submit.disabled = false;
      if (!saved) return;
      place.list();
      answers.lastElementChild.dataset.fresh = '';
      area.value = '';
      submit.hidden = true;
      grow(area);
    };
    area.addEventListener('input', () => { submit.hidden = !area.value.trim(); grow(area); });
    saveKey(area, run);
    submit.addEventListener('click', run);
    pen.addEventListener('click', event => { if (event.target === pen) area.focus(); });
    pen.append(area, submit);
    box.append(el('p', place.ask.question, 'ask-question'), answers, pen);
    return box;
  }

  // ---- 코멘트 쓰기: 넓으면 오른쪽 칸, 좁으면 팝업
  function start(place, anchor) {
    hidePicker();
    getSelection()?.removeAllRanges();
    if (narrow()) { openSheet(place, anchor); return; }
    if (!freeCompose()) return;
    begin(place, anchor);
  }
  // 쓰던 것이 비어 있으면 접고 true, 글자가 있으면 그 칸으로 데려가고 false
  function freeCompose() {
    if (compose?.area.value.trim()) {
      notice.info('쓰던 코멘트를 먼저 저장하거나 취소해 주세요.');
      compose.area.focus();
      return false;
    }
    if (compose) endCompose();
    return true;
  }
  // 답글: 그 코멘트 상자 안에서 쓴다.
  function startReply(place, replyTo) {
    if (!freeCompose()) return;
    const box = el('div', null, 'note-reply note-compose');
    const area = textarea('답글', 'note-pen');
    const submit = button('저장', {small:true, primary:true});
    const foot = el('div', null, 'note-foot');
    foot.append(button('취소', {small:true, onClick:() => endCompose()}), submit);
    box.append(area, foot);
    compose = {place, replyTo, area, element:box};
    const run = async () => {
      if (submit.disabled || !area.value.trim()) return;
      submit.disabled = true;
      const saved = await save(place, null, area.value, replyTo);
      submit.disabled = false;
      if (saved) endCompose();
    };
    submit.addEventListener('click', () => void run());
    area.addEventListener('input', () => { grow(area); layout(); });
    area.addEventListener('keydown', event => {
      if (event.key !== 'Escape' || event.isComposing || area.value.trim()) return;
      event.preventDefault(); // 팝업 안에서는 답글 칸만 접는다
      endCompose();
    });
    saveKey(area, run);
    redraw(place);
    grow(area);
    layout();
    area.focus({preventScroll:true});
  }
  function begin(place, anchor) {
    const box = noteBox('form', 'note-card note-compose');
    const area = textarea('코멘트', 'note-pen');
    const submit = button('저장', {small:true, primary:true, submit:true});
    const foot = el('div', null, 'note-foot');
    foot.append(button('취소', {small:true, onClick:() => { endCompose(); place.button.focus({preventScroll:true}); }}), submit);
    box.append(area, foot);
    compose = {place, anchor, area, element:box};
    const run = async () => {
      if (submit.disabled || !area.value.trim()) return;
      submit.disabled = true;
      const saved = await save(place, anchor, area.value);
      submit.disabled = false;
      if (saved) endCompose(saved.id);
    };
    box.addEventListener('submit', event => { event.preventDefault(); void run(); });
    area.addEventListener('input', () => { grow(area); layout(); });
    area.addEventListener('keydown', event => { if (event.key === 'Escape' && !event.isComposing && !area.value.trim()) endCompose(); });
    saveKey(area, run);
    paint(place);
    drawSide();
    grow(area);
    layout();
    area.focus({preventScroll:true});
  }
  function endCompose(savedId) {
    const place = compose?.place;
    compose = null;
    if (place) redraw(place);
    if (savedId) point(savedId);
  }
  function openSheet(place, anchor) {
    const area = textarea('코멘트', 'control');
    area.rows = 3;
    const list = el('div', null, 'note-list');
    const replying = () => Boolean(compose) && box.element.contains(compose.element);
    const box = popup({title:'코멘트', changed:() => Boolean(area.value.trim() || replying() && compose.area.value.trim()), onClose() {
      box.element.remove();
      if (sheet === box) sheet = null;
      if (replying()) endCompose();
    }, onSubmit:async () => {
      if (!area.value.trim() || replying() && !freeCompose()) return;
      box.setBusy(true);
      const saved = await save(place, anchor, area.value);
      box.setBusy(false);
      if (!saved) return;
      paint(place);
      drawSide();
      box.close();
    }});
    box.place = place;
    box.list = () => { if (!anchor) list.replaceChildren(...threads(place.comments).map(comment => commentCard(place, comment, {withQuote:true}))); };
    box.list();
    box.body.append(anchor ? el('q', anchor.quote, 'note-quote') : list, area);
    box.foot.append(button('취소', {onClick:box.requestClose}), button('저장', {primary:true, submit:true}));
    sheet = box;
    box.open(area);
  }

  // ---- 오른쪽 칸
  function drawSide() {
    if (!side) return;
    const cards = [];
    for (const place of places) {
      if (place.position === null || place.ask) continue;
      const group = threads(place.comments).map(comment => ({comment, at:comment.quote && !comment.lost ? findQuote(place.text.textContent, comment) : -1, node:commentCard(place, comment)}));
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
    if (narrow()) openSheet(place, null); else point(mark.dataset.comment);
  });

  // ---- 글자 고르기 → '코멘트' 버튼
  function hidePicker() { picker.hidden = true; picked = null; }
  function onSelect() {
    const selection = getSelection();
    if (element.hidden || !text || !selection?.rangeCount || selection.isCollapsed) { hidePicker(); return; }
    const range = selection.getRangeAt(0);
    const place = places.find(item => item.text?.contains(range.startContainer));
    if (!place || place.position === null) { hidePicker(); return; }
    // 고른 글이 여러 문단에 걸치면 첫 문단까지만 잡는다.
    const inside = document.createRange();
    inside.selectNodeContents(place.text);
    if (place.text.contains(range.endContainer)) inside.setEnd(range.endContainer, range.endOffset);
    const end = inside.toString().length;
    inside.setEnd(range.startContainer, range.startOffset);
    // 표나 그림(글 속 요소) 안의 글자는 본문에 그대로 있지 않아서 문구 대신 요소 전체에 남긴다.
    const block = (range.startContainer.nodeType === 1 ? range.startContainer : range.startContainer.parentNode).closest('.blk');
    const anchor = anchorAt(place.text.textContent, inside.toString().length, end);
    if (!anchor) { hidePicker(); return; }
    picked = {place, anchor:block ? null : anchor};
    const rects = range.getClientRects(), last = rects[rects.length - 1], base = element.getBoundingClientRect();
    if (!last) { hidePicker(); return; }
    picker.hidden = false;
    picker.style.top = last.bottom - base.top + 8 + 'px';
    picker.style.left = Math.max(0, Math.min(last.right - base.left - picker.offsetWidth / 2, base.width - picker.offsetWidth)) + 'px';
  }
  document.addEventListener('selectionchange', onSelect);
  // 손가락으로 누르면 고른 글이 먼저 풀리므로, 떼기 전에(pointerdown) 받는다. 키보드는 click으로 온다.
  const usePicked = event => { event.preventDefault(); if (picked) start(picked.place, picked.anchor); };
  picker.addEventListener('pointerdown', usePicked);
  picker.addEventListener('click', usePicked);

  // ---- 열기·닫기
  function render(draft) {
    env = {};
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
    text = el('div', null, 'reader-text');
    side = el('aside', null, 'reader-side');
    side.setAttribute('aria-label', '코멘트');
    side.dataset.ready = '';
    const live = places.filter(place => place.position !== null), gone = places.filter(place => place.position === null && place.comments.length);
    text.append(title, meta, ...live.map(paragraph));
    // 문단이 통째로 지워진 코멘트와 답은 글 아래에 그 문단과 함께 남긴다.
    if (gone.length) {
      const box = el('section', null, 'reader-gone');
      box.append(el('h3', '지금 글에 없는 자리'));
      for (const place of gone) {
        const item = el('div'), list = el('div');
        place.list = () => list.replaceChildren(...threads(place.comments).map(comment => commentCard(place, comment)));
        place.list();
        item.append(el('del', place.ask?.question ?? brief(place.content), 'note-quote'), list);
        place.row = item;
        box.append(item);
      }
      text.append(box);
    }
    const body = el('div', null, 'reader-body');
    body.append(text, side);
    card.replaceChildren(body, road.element);
    observer?.disconnect();
    observer?.observe(text);
    drawSide();
    return title;
  }
  // 공개한 글은 발행한 날짜와 시간, 공개 전이면 마지막으로 고친 날
  function drawStatus() {
    status.replaceChildren(...publicStatus(post, rights.manage && (() => onPublic(post))));
    const at = post.publications?.published_at;
    when.textContent = at ? cardDay(at) + ' ' + postTime(at) : cardDay(post.written);
  }
  // 못 열면 false
  async function open(draftId, commentId) {
    const token = ++request;
    notice.busy('불러오는 중…');
    const [draft, rows, kept, changed] = await Promise.all([
      client.schema('blog').from('drafts').select('id,title,categories(name),body,created_at,updated_at,writer,writers!blog_drafts_writer_fkey(name,badge),publications(comments_public,published_at)').eq('author_id', owner).eq('id', draftId).maybeSingle(),
      client.schema('blog').from('draft_paragraphs').select(`id,position,content,saved_by,comments(${fields})`).eq('draft_id', draftId).order('position'),
      client.schema('blog').from('draft_versions').select('id').eq('draft_id', draftId).order('revision'),
      changedPosts(client, draftId),
    ]);
    if (disposed || token !== request) return false;
    if (draft.error || rows.error || kept.error || !changed || !draft.data) {
      notice.bad('글을 열지 못했어요. 새로고침을 눌러 주세요.');
      return false;
    }
    await settled();
    if (disposed || token !== request) return false;
    notice.clear();
    if (!onShow(draftId)) return false;
    compose = null;
    versions = kept.data.map(version => version.id);
    queries.open(rows.data);
    edit.hidden = !rights.edits(draft.data.writer);
    post = {id:draftId, title:draft.data.title, publications:draft.data.publications, written:draft.data.updated_at || draft.data.created_at, changed:changed.has(draftId)};
    places = rows.data.map(row => ({id:row.id, position:row.position, content:row.content, ask:askBlock(row.content),
      comments:[...row.comments].sort((a, b) => new Date(a.created_at) - new Date(b.created_at))}));
    element.hidden = false;
    const title = render(draft.data);
    if (commentId) point(commentId);
    else { title.focus({preventScroll:true}); if (element.getBoundingClientRect().top < 0) element.scrollIntoView({block:'start'}); }
    return true;
  }
  const dirty = () => Boolean(compose?.area.value.trim()) || places.some(place => place.area?.value.trim());
  function close() {
    request++;
    compose = null;
    places = [];
    text = side = post = status = when = null;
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
  return {element, open, close, dirty, setPublic, back:leave, leave() { request++; sheet?.close(); hidePicker(); },
    dispose() { disposed = true; document.removeEventListener('selectionchange', onSelect); sheet?.close(); close(); road.dispose(); }};
}
