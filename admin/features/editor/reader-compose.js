// 글 읽기의 코멘트 쓰기: 새 코멘트, 답글, 좁은 화면의 팝업. 쓰는 중인 칸은 한 번에 하나이고, 그 상태는 여기만 바꾼다.
import { button, el } from '../../design/ui.js';
import { popup } from '../../design/popup.js';
import { threads } from '../../shared/post/comment-logic.js';
import { grow, noteBox, saveKey, textarea } from './reader-parts.js';

// 아래는 모두 reader.js의 함수다. writable(), narrow(): 쓸 수 있는지, 좁은 화면인지. save(자리, 문구, 글, 답글이면 그 위 코멘트 id, 답글이 받은 문구): 저장한 코멘트 또는 null
// commentCard, paint, drawSide, redraw, layout, point: 그리기와 짚기. hidePicker(): 고른 글자의 말풍선을 감춘다
export function mountCompose({notice, writable, narrow, save, commentCard, paint, drawSide, redraw, layout, point, hidePicker}) {
  let compose = null, sheet = null; // 쓰는 중인 칸 {place, anchor 또는 replyTo, area, element}, 열린 팝업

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
  // 답글: 그 코멘트 상자 안에서 쓴다. quote: 코멘트 글에서 골라 받은 문구
  function startReply(place, replyTo, quote) {
    if (!freeCompose()) return;
    const box = el('div', null, 'note-reply note-compose');
    const area = textarea('답글', 'note-pen');
    const submit = button('저장', {small:true, primary:true});
    const foot = el('div', null, 'note-foot');
    foot.append(button('취소', {small:true, onClick:() => endCompose()}), submit);
    if (quote) box.append(el('q', quote, 'note-quote'));
    box.append(area, foot);
    compose = {place, replyTo, area, element:box};
    const run = async () => {
      if (submit.disabled || !area.value.trim()) return;
      submit.disabled = true;
      const saved = await save(place, null, area.value, replyTo, quote);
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
    box.body.append(anchor ? el('q', anchor.quote, 'note-quote') : list);
    if (writable()) {
      box.body.append(area);
      box.foot.append(button('취소', {onClick:box.requestClose}), button('저장', {primary:true, submit:true}));
    }
    sheet = box;
    box.open(area);
  }
  return {start, startReply, openSheet, get now() { return compose; }, get sheet() { return sheet; }, drop() { compose = null; }, closeSheet() { sheet?.close(); }};
}
