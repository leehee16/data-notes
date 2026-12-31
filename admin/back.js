// 작업공간에서 뒤로 가기(휴대폰에서 밀기 포함)의 규칙 하나.
//   화면 안에서 무엇을 열면 방문 기록이 하나 생기고, 뒤로 가면 맨 위에 열린 것이 닫힌다.
//   화면의 버튼으로 닫아도 그 기록까지 같이 지워서, 어느 쪽으로 닫아도 다음 뒤로 가기가 같은 곳으로 간다.
// 작업공간의 방문 기록은 모두 여기서 만든다(history.pushState를 다른 곳에서 부르지 않는다).
// 기록마다 적는 것 — at: 이 탭에서 몇 번째인지, popups: 그때 열려 있던 팝업 수, over: 몇 칸 앞이 이 글을 연 목록인지(글에서 이어진 글로 가면 한 칸씩 늘어난다).

const place = () => history.state?.at ?? 0;
const popupsHere = () => history.state?.popups ?? 0;

let at = place(), from = at, address = location.href;
let popups = []; // 열린 순서. {isOpen, requestClose()}
let moving = null, stopped = false;
// 기록마다 보던 자리. 사파리는 화면을 바꾼 뒤의 자리를 적어 두어서 우리가 적고 되돌린다.
const seats = new Map();
history.scrollRestoration = 'manual';

function push(url, note) {
  seats.set(at, scrollY);
  history.pushState({at:place() + 1, ...note}, '', url);
  history.scrollRestoration = 'manual';
  at = place();
  seats.delete(at);
  address = location.href;
}

// 우리가 부른 이동. 화면은 이미 맞춰 두었으므로 이때의 popstate는 아무에게도 알리지 않는다.
function move(by, undo = false) {
  if (!by || stopped) return;
  let done;
  const promise = new Promise(resolve => { done = resolve; });
  moving = {target:at + by, undo, promise, done, timer:setTimeout(finish, 1000)};
  history.go(by);
}
function finish() {
  const {done, timer} = moving;
  clearTimeout(timer);
  moving = null;
  settle();
  done();
}

// 열린 팝업 수와 방문 기록을 맞춘다. 같은 차례에 하나를 닫고 다른 것을 열면 기록은 그대로다.
function settle() {
  if (stopped || moving) return;
  popups = popups.filter(box => box.isOpen);
  if (popups.length < popupsHere()) { move(popups.length - popupsHere()); return; }
  while (popups.length > popupsHere()) push(location.href, {popups:popupsHere() + 1});
}

// design/popup.js와 필터 창이 열리고 닫힐 때마다 알린다.
document.addEventListener('ui-popup', ({detail:box}) => {
  if (!popups.includes(box)) popups.push(box);
  queueMicrotask(settle);
});

// 다른 popstate보다 먼저(capture) 받는다.
window.addEventListener('popstate', event => {
  const same = location.href === address;
  if (!moving?.undo) seats.set(at, scrollY);
  from = at;
  at = place();
  address = location.href;
  if (moving?.target === at) {
    event.stopImmediatePropagation();
    if (!same) takeSeat(); // 팝업만 닫았으면 그대로 둔다(목차에서 고른 자리로 가는 중일 수 있다)
    finish();
    return;
  }
  // 뒤로 갔으면 위에 열린 팝업부터 닫는다. 쓰던 것이 있어 닫히지 않으면(팝업이 묻는다) 있던 자리로 돌아간다.
  for (const box of popups.filter(one => one.isOpen).slice(popupsHere()).reverse()) {
    box.requestClose();
    if (!box.isOpen) continue;
    event.stopImmediatePropagation();
    undoBack();
    return;
  }
  if (same) event.stopImmediatePropagation();
  queueMicrotask(settle);
}, {capture:true});

// 새로고침해서 팝업이 사라진 자리
queueMicrotask(settle);

// 하던 이동이 끝날 때까지. 기록을 새로 만들거나 바꾸기 전에 기다린다.
export async function settled() {
  await null;
  settle();
  while (moving) await moving.promise;
}
// 돌아온 화면을 보던 자리로 옮긴다. 화면을 바꾼 뒤에 부른다.
export function takeSeat() {
  if ((!moving || moving.target === at) && seats.has(at)) scrollTo({top:seats.get(at), behavior:'instant'});
}
// 다른 화면으로
export const goTo = url => push(url);
// 목록 위에 하나를 연다
export const openStep = url => push(url, {over:1});
// 연 것 위에 이어진 것을 연다(읽던 글 → 글 링크). 뒤로 가면 읽던 것이고, closeStep은 목록까지 간다.
export const openNext = url => { const over = Number(history.state?.over); push(url, over ? {over:over + 1} : {}); };
// 연 것을 그 자리에서 다른 것으로 바꾼다(읽던 글 → 편집)
export function swapStep(url) {
  history.replaceState(history.state, '', url);
  address = location.href;
}
// 연 것을 닫는다. 목록에서 연 것이 아니면(주소로 바로 들어옴) 주소만 목록으로 바꾼다.
export function closeStep(url) {
  const over = Number(history.state?.over) || 0; // 예전에 적힌 true는 1
  scrollTo({top:over && seats.get(at - over) || 0, behavior:'instant'});
  if (over) move(-over); else swapStep(url);
}
// 한 칸만 닫는다(묶음 페이지 위에 연 글). 화면은 부른 쪽이 맞춘다
export const backOne = () => move(-1);
// 방금 뒤로 간 것을 되돌린다
export function undoBack() { move(from - at, true); }
// 화면을 모두 치운 뒤에는 방문 기록을 건드리지 않는다
export function stopBack() { stopped = true; }
