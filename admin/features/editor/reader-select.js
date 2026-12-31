// 글 읽기에서 글자를 고르면 그 옆에 뜨는 말풍선: 답글, 클립보드, 엔티티. 본문, 코멘트, 답글 어디서나 뜬다.
// 마우스는 고른 글 위에, 손가락은 기본 복사 메뉴를 피해 아래에 놓는다.
import { el } from '../../design/ui.js';
import { anchorAt } from '../../shared/post/comment-logic.js';

// element: 글 읽기 화면. sheet(): 열려 있는 코멘트 창(없으면 null). isOpen(): 글이 열려 있는지. places(): 문단들.
// can: {write(): 코멘트를 쓸 수 있는지, clip: 클립보드에 담을 수 있는지, entity: 엔티티를 등록할 수 있는지}
// on: {reply(picked), clip(picked), entity(picked)}
// picked: {text 고른 글 전체, body: 본문이면 {place, anchor, start, end, block, inside}, comment: 코멘트 글이면 {id, quote}, name 엔티티 이름}
export function mountSelect({element, sheet, isOpen, places, can, on}) {
  const menu = el('div', null, 'reader-pick');
  menu.setAttribute('role', 'toolbar');
  menu.setAttribute('aria-label', '고른 글');
  menu.hidden = true;
  let picked = null;
  function hidePicker() { menu.hidden = true; picked = null; }
  const item = (label, run) => {
    const node = el('button', label, 'reader-pick-item');
    node.type = 'button';
    // 손가락으로 누르면 고른 글이 먼저 풀리므로, 떼기 전에(pointerdown) 받는다. 키보드는 click으로 온다.
    const press = event => {
      event.preventDefault();
      event.stopPropagation();
      const now = picked;
      if (!now) return;
      hidePicker();
      run(now);
    };
    node.addEventListener('pointerdown', press);
    node.addEventListener('click', press);
    menu.append(node);
    return node;
  };
  const reply = item('답글', now => on.reply(now));
  const clip = item('클립보드', now => on.clip(now));
  const entity = item('엔티티', now => on.entity(now));

  // 고른 것에서 box 안에 든 부분만: 그 안의 글자 자리. 처음이 box 밖이면 null
  function within(range, box) {
    if (!box.contains(range.startContainer)) return null;
    const inside = document.createRange();
    inside.selectNodeContents(box);
    const all = box.contains(range.endContainer);
    if (all) inside.setEnd(range.endContainer, range.endOffset);
    const end = inside.toString().length;
    inside.setEnd(range.startContainer, range.startOffset);
    return {start:inside.toString().length, end, all};
  }
  function read() {
    const selection = getSelection();
    if (element.hidden || !isOpen() || !selection?.rangeCount || selection.isCollapsed) return null;
    const range = selection.getRangeAt(0);
    const at = range.startContainer.nodeType === 1 ? range.startContainer : range.startContainer.parentNode;
    const open = sheet();
    const root = open?.contains(at) ? open : element.contains(at) ? element : null;
    if (!root || at.closest('textarea, input, .reader-pick, .reader-top, .reader-bottom')) return null;
    const text = selection.toString().trim();
    if (!text) return null;
    const found = {text, body:null, comment:null, name:text};
    const place = places().find(one => one.text?.contains(range.startContainer));
    const line = !place && at.closest('.note-text, .ask-text');
    if (place) {
      // 고른 글이 여러 문단에 걸치면 첫 문단까지만 잡는다.
      const spot = within(range, place.text);
      const anchor = spot && place.position !== null ? anchorAt(place.text.textContent, spot.start, spot.end) : null;
      if (anchor) {
        const start = place.text.textContent.indexOf(anchor.quote, spot.start);
        // 표나 그림(글 속 요소) 안의 글자는 본문에 그대로 있지 않아서 문구 대신 요소 전체에 남긴다.
        found.body = {place, anchor, start, end:start + anchor.quote.length, block:Boolean(at.closest('.blk')), inside:spot.all};
        found.name = anchor.quote;
      }
    } else if (line) {
      const holder = line.closest('[data-comment]');
      const spot = within(range, line);
      const quote = spot && line.textContent.slice(spot.start, spot.end).trim();
      if (holder && quote) {
        found.comment = {id:holder.dataset.comment, quote};
        found.name = quote;
      }
    }
    return {found, range, root};
  }
  function put(range, root) {
    const rects = range.getClientRects();
    if (!rects.length) { hidePicker(); return; }
    if (menu.parentNode !== root) root.append(menu);
    menu.hidden = false;
    const base = root.getBoundingClientRect(), first = rects[0], last = rects[rects.length - 1];
    const below = window.matchMedia?.('(pointer:coarse)').matches || first.top - menu.offsetHeight - 8 < Math.max(base.top, 0);
    const line = below ? last : first;
    const top = below ? last.bottom + 8 : first.top - menu.offsetHeight - 8;
    const left = Math.max(base.left, Math.min(line.left + line.width / 2 - menu.offsetWidth / 2, base.right - menu.offsetWidth));
    menu.style.top = top - base.top - root.clientTop + 'px';
    menu.style.left = left - base.left - root.clientLeft + 'px';
  }
  function show() {
    const now = read();
    if (!now) { hidePicker(); return; }
    const {found} = now;
    reply.hidden = !(can.write() && (found.body || found.comment));
    clip.hidden = !can.clip;
    entity.hidden = !can.entity || found.name.includes('\n');
    if (reply.hidden && clip.hidden && entity.hidden) { hidePicker(); return; }
    picked = found;
    put(now.range, now.root);
  }
  // 창 안에서 글을 넘기면 말풍선도 따라간다.
  const moved = () => { if (!menu.hidden) show(); };
  document.addEventListener('selectionchange', show);
  document.addEventListener('scroll', moved, true);
  return {picker:menu, hidePicker, dispose() {
    document.removeEventListener('selectionchange', show);
    document.removeEventListener('scroll', moved, true);
    menu.remove();
  }};
}
