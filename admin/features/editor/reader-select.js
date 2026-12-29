// 글 읽기에서 글자를 고르면 그 옆에 뜨는 '코멘트' 버튼
import { button } from '../../design/ui.js';
import { anchorAt } from '../../shared/post/comment-logic.js';

// element: 글 읽기 화면. isOpen(): 글이 열려 있는지. places(): 문단들. writable(): 쓸 수 있는지. start(문단, 문구): 쓰기를 연다
export function mountSelect({element, isOpen, places, writable, start}) {
  const picker = button('코멘트', {small:true, className:'reader-pick'});
  picker.hidden = true;
  let picked = null;
  function hidePicker() { picker.hidden = true; picked = null; }
  function onSelect() {
    const selection = getSelection();
    if (element.hidden || !isOpen() || !selection?.rangeCount || selection.isCollapsed) { hidePicker(); return; }
    const range = selection.getRangeAt(0);
    const place = places().find(item => item.text?.contains(range.startContainer));
    if (!place || place.position === null || !writable()) { hidePicker(); return; }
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
  return {picker, hidePicker, dispose() { document.removeEventListener('selectionchange', onSelect); }};
}
