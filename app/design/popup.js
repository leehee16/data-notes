// 공통 팝업. 브라우저 기본 dialog에 우리 모양을 입힌다. 모양은 parts.css의 .ui-popup.
//   제목과 X / 내용(body) / 버튼 줄(foot: 지우기는 왼쪽 끝, 취소, 저장은 오른쪽 끝)
// X·Esc·바깥 누르기·휴대폰 뒤로 가기로 닫힌다. 쓰던 내용이 있으면(changed) 닫기 전에 같은 창의 버튼 줄에서 한 번 묻는다.
// 열리고 닫힐 때마다 'ui-popup'으로 알린다. 작업공간은 이것을 받아 뒤로 가기로 닫히게 한다(admin/back.js).
// 저장 실패 같은 안내는 창 안에 적지 않고 말풍선(notice.js)에 띄운다. 창이 열려 있으면 말풍선이 창 위로 올라온다.
import { announcePopup, button, el, iconButton } from './ui.js';

let count = 0;
const BUSY_MS = 10000; // 저장이 이보다 오래 걸리면 닫을 수 있게 풀어 준다.

// frameHeight: 비동기 내용에 미리 확보할 CSS 높이. 생략하면 내용에 맞춘다.
// wide: 자세히 보기 폭. changed(): 쓰던 내용이 있는지. onSubmit(): 저장(Enter 포함). onClose(): 닫힌 뒤.
export function popup({title = '', wide = false, frameHeight, className = '', changed, onSubmit, onClose} = {}) {
  const element = el('dialog', null, ['ui-popup', wide && 'ui-popup-wide', frameHeight && 'ui-popup-framed', className].filter(Boolean).join(' '));
  if (frameHeight) element.style.setProperty('--popup-frame-height', frameHeight);
  const form = el('form', null, 'ui-popup-form');
  const head = el('header', null, 'ui-popup-head');
  const heading = el('h2', title, 'ui-popup-title');
  const body = el('div', null, 'ui-popup-body');
  const foot = el('div', null, 'ui-popup-foot');
  heading.id = `ui-popup-${++count}`;
  element.setAttribute('aria-labelledby', heading.id);
  element.tabIndex = -1;
  head.append(heading, iconButton('닫기', 'close', {className:'button button-icon ui-popup-close', onClick:() => requestClose()}));
  form.append(head, body, foot);
  element.append(form);

  let answer = null, busySince = 0, stopped = [];
  function setBusy(on) {
    for (const node of stopped) node.disabled = false;
    stopped = on ? [...foot.querySelectorAll('button')].filter(node => !node.disabled) : [];
    for (const node of stopped) node.disabled = true;
    busySince = on ? Date.now() : 0;
  }
  const busy = () => Boolean(busySince) && Date.now() - busySince < BUSY_MS;

  // 같은 창의 버튼 줄에서 되묻는다. true / false
  function ask(question, yes) {
    answer?.(false);
    return new Promise(resolve => {
      const kept = [...foot.childNodes], focused = document.activeElement;
      const words = el('p', question, 'ui-popup-question');
      words.setAttribute('role', 'alert');
      const no = button('취소', {onClick:() => answer?.(false)});
      answer = value => {
        answer = null;
        body.inert = false;
        foot.replaceChildren(...kept);
        if (!value && element.contains(focused)) focused.focus();
        resolve(value);
      };
      body.inert = true;
      foot.replaceChildren(words, no, button(yes, {primary:true, onClick:() => answer?.(true)}));
      no.focus();
    });
  }
  async function requestClose() {
    if (busy()) return;
    if (answer) { answer(false); return; }
    if (changed?.() && !await ask('저장하지 않은 내용이 있어요. 닫을까요?', '닫기')) return;
    close();
  }
  function close() {
    if (element.open) element.close();
    announcePopup(box);
  }

  form.addEventListener('submit', event => {
    event.preventDefault();
    if (!answer && !busySince) onSubmit?.();
  });
  // 글자를 끌어서 고르다 바깥에서 손을 떼도 닫히지 않게, 바깥에서 누르기 시작한 것만 센다.
  let outside = false;
  element.addEventListener('pointerdown', event => { outside = event.target === element; });
  element.addEventListener('click', event => { if (outside && event.target === element) requestClose(); });
  // Esc: 되묻기를 취소하고 또 누르면 브라우저가 묻지 않고 닫아 버려서(cancel 이벤트의 규칙) 키를 직접 받는다.
  // 안쪽 칸이 먼저 쓴 Esc(이름 되돌리기, 열린 고르기 목록)는 건드리지 않는다.
  element.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || event.isComposing || event.defaultPrevented || event.target.closest?.('option')) return;
    event.preventDefault();
    requestClose();
  });
  // 휴대폰 뒤로 가기. 파일 고르기 창의 취소도 여기로 올라와서 팝업 자신의 것만 받는다.
  element.addEventListener('cancel', event => {
    if (event.target !== element || !event.cancelable) return;
    event.preventDefault();
    requestClose();
  });
  element.addEventListener('close', event => {
    if (event.target !== element) return;
    answer?.(false);
    setBusy(false);
    announcePopup(box);
    onClose?.();
  });

  const box = {
    element, form, heading, body, foot, ask, setBusy,
    requestClose:() => void requestClose(),
    close,
    get isOpen() { return element.open && element.isConnected; },
    // focus: 처음 초점을 둘 칸. 없으면 창 자체. 휴대폰에서는 자판이 바로 올라오지 않게 늘 창에 둔다.
    open(focus) {
      if (!element.isConnected) document.body.append(element);
      if (!element.open) element.showModal();
      body.scrollTop = 0;
      const touch = window.matchMedia?.('(pointer:coarse)').matches;
      (focus && !touch ? focus : element).focus();
      announcePopup(box);
    },
  };
  return box;
}

// 열린 창이 없을 때 묻기(브라우저 confirm 대신). true / false
export function ask(question, yes) {
  return new Promise(resolve => {
    let result = false;
    const box = popup({title:question, onClose() { box.element.remove(); resolve(result); }});
    const no = button('취소', {onClick:() => box.close()});
    box.element.setAttribute('role', 'alertdialog');
    box.foot.append(no, button(yes, {primary:true, onClick() { result = true; box.close(); }}));
    box.open(no);
  });
}
