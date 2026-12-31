// 안내 문구는 로고 옆 에이전트 말풍선에서 보여 준다. 한 번에 하나.
// 색: 성공 초록 · 실패 빨강 · 되돌리기 하늘색 · 그 밖(진행·알림) 흰색. 모양은 parts.css.
// 성공·알림은 글자 수에 비례한 시간(4.5~8초) 동안 떴다 사라지고, 실패는 닫거나 다음 안내·화면 이동까지 남는다.
// 마우스를 올리거나 말풍선 안에 포커스가 있는 동안에는 자동 사라짐을 멈춘다. 닫기 버튼으로 바로 닫을 수 있다.
// 되돌리기가 떠 있는 동안 온 다른 안내는 되돌리기가 끝난 뒤에 보인다.
// 공통 팝업(popup.js)이 열려 있으면 헤더가 가려지므로 안내를 모두 그 창에 띄우고, 창이 닫히면 로고 옆으로 돌아온다.
// 모달 안에서도 로고 옆과 같은 좌표에 놓아 닫기·되돌리기를 누를 수 있게 한다.
// 한 화면에 하나만 띄우는 단일 슬롯이다(큐 FIFO가 아니다). 나중에 AI 말풍선(#210)과 공존할 때는 소스를 분리해 각자 슬롯을 둔다.
export const showMs = text => Math.min(8000, Math.max(4500, 2500 + String(text ?? '').length * 80));

const NS = 'http://www.w3.org/2000/svg';
let region, bubble, shape, outline, check, label, button, close, timer;
let active = false; // 자동 사라짐 타이머가 도는 중
let endsAt = 0; // 타이머가 끝날 시각
let remaining = 0; // 남은 표시 시간(밀리초)
let hovered = false;
let focused = false;
let message = null; // {text, tone, from}
let undo = null; // {text, run, from}

function svg(tag, attributes) {
  const element = document.createElementNS(NS, tag);
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
  return element;
}

function pauseTimer() {
  if (!active) return;
  clearTimeout(timer);
  active = false;
  remaining = Math.max(0, endsAt - Date.now());
}

function startTimer(ms) {
  clearTimeout(timer);
  remaining = Math.max(0, ms);
  endsAt = Date.now() + remaining;
  active = true;
  timer = setTimeout(() => { active = false; message = null; paint(); }, remaining);
}

function resumeTimer() {
  if (active || hovered || focused) return;
  const now = undo ? {text:undo.text, tone:'undo'} : message;
  if (!now || (now.tone !== 'ok' && now.tone !== 'info')) return;
  if (remaining <= 0) return;
  startTimer(remaining);
}

function dismiss() {
  message = undo = null;
  paint();
}

function build() {
  if (region) return true;
  if (typeof document === 'undefined' || !document.body?.append || !document.createElementNS) return false;
  region = document.createElement('div');
  region.className = 'notice';
  region.setAttribute('role', 'status');
  bubble = document.createElement('div');
  bubble.className = 'notice-bubble';
  bubble.hidden = true;
  shape = svg('svg', {class:'notice-shape', 'aria-hidden':'true', preserveAspectRatio:'none'});
  outline = svg('path', {});
  shape.append(outline);
  check = svg('svg', {class:'notice-check', viewBox:'0 0 24 24', fill:'none', stroke:'currentColor', 'stroke-width':'2.6',
    'stroke-linecap':'round', 'stroke-linejoin':'round', 'aria-hidden':'true'});
  check.append(svg('path', {d:'m20 6-11 11-5-5'}));
  label = document.createElement('span');
  label.className = 'notice-text';
  button = document.createElement('button');
  button.type = 'button';
  button.className = 'notice-undo';
  button.textContent = '되돌리기';
  button.addEventListener('click', () => undo?.run());
  close = document.createElement('button');
  close.type = 'button';
  close.className = 'notice-close';
  close.setAttribute('aria-label', '안내 닫기');
  close.textContent = '×';
  close.hidden = true;
  close.addEventListener('click', () => { close.blur?.(); focused = false; hovered = false; dismiss(); });
  bubble.append(shape, check, label, button, close);
  bubble.addEventListener('pointerenter', () => { hovered = true; pauseTimer(); });
  bubble.addEventListener('pointerleave', () => { hovered = false; resumeTimer(); });
  bubble.addEventListener('focusin', () => { focused = true; pauseTimer(); });
  bubble.addEventListener('focusout', event => {
    const next = event?.relatedTarget;
    focused = !!(next && bubble.contains?.(next));
    resumeTimer();
  });
  region.append(bubble);
  if (typeof ResizeObserver === 'function') new ResizeObserver(draw).observe(bubble);
  const relocate = () => { if (!bubble.hidden) place(); };
  document.addEventListener?.('ui-popup', relocate);
  document.addEventListener?.('toggle', event => {
    if (event.target.tagName === 'DIALOG') relocate();
  }, true);
  globalThis.window?.addEventListener?.('resize', relocate);
  document.addEventListener?.('scroll', () => {
    if (!bubble.hidden && region.classList.contains('notice-dialog')) place();
  }, true);
  return true;
}

// 네이티브 모달 안에 두어 배경의 inert 처리와 상관없이 버튼을 쓸 수 있다.
function place() {
  const dialog = document.activeElement?.closest?.('dialog:modal')
    ?? [...document.querySelectorAll('dialog[open]')].filter(node => node.matches(':modal')).at(-1);
  // 로고가 지금 보이는 곳: 작업공간 PC는 사이드바, 그 밖은 헤더
  const header = [...document.querySelectorAll('.side-brand, .masthead .brand-hello')].find(node => node.getClientRects().length)
    ?? document.querySelector('.masthead .brand-hello');
  const host = dialog ?? header ?? document.body;
  if (region.parentElement !== host) host.append(region);
  region.className = header ? (dialog ? 'notice notice-dialog' : 'notice') : 'notice notice-loose';
  if (dialog && header) {
    const rect = header.getBoundingClientRect();
    region.style.setProperty('--notice-header-left', rect.left + 'px');
    region.style.setProperty('--notice-header-middle', (rect.top + rect.height / 2) + 'px');
  }
}

// 손그림 선을 말풍선 실제 크기로 그린다(늘려 그리면 긴 말에서 꼬리가 같이 커진다).
function draw() {
  const w = bubble.offsetWidth, h = bubble.offsetHeight;
  if (!w || !h) return;
  const m = h / 2;
  shape.setAttribute('viewBox', `0 0 ${w} ${h}`);
  outline.setAttribute('d', `M16,4 C${w * .3},1.5 ${w * .65},3.8 ${w - 9},2.4 C${w - 3},2.2 ${w - 1.5},6 ${w - 2},11 `
    + `C${w - 1},${m} ${w - 3},${h - 11} ${w - 2.4},${h - 7} C${w - 2.8},${h - 3} ${w - 7},${h - 1.6} ${w - 14},${h - 2.4} `
    + `C${w * .62},${h - 1.2} ${w * .36},${h - 3.6} 18,${h - 2} C12,${h - 1.6} 10,${h - 5} 10.4,${h - 9} `
    + `L10,${m + 6} L1.5,${m + 1} L10,${m - 5} C9,11 9,5 16,4 Z`);
}

function paint() {
  clearTimeout(timer);
  active = false;
  const now = undo ? {text:undo.text, tone:'undo'} : message;
  bubble.hidden = !now;
  if (!now) { label.textContent = ''; remaining = 0; hovered = focused = false; return; }
  place();
  bubble.dataset.tone = now.tone;
  check.toggleAttribute('hidden', now.tone !== 'ok');
  button.hidden = now.tone !== 'undo';
  close.hidden = now.tone === 'undo' || now.tone === 'busy';
  label.textContent = now.text;
  draw();
  const timed = now.tone === 'ok' || now.tone === 'info';
  remaining = timed ? showMs(now.text) : 0;
  if (timed && !hovered && !focused) startTimer(remaining);
}

// 화면을 옮기면 앞 화면의 안내는 지운다.
export function clearNotice() {
  message = undo = null;
  if (bubble) paint();
}

// 화면마다 하나씩 만든다. owner: 그 화면의 맨 바깥 요소(화면에서 빠진 뒤의 늦은 결과는 띄우지 않는다).
export function createNotice(owner) {
  const from = {};
  let latest = 0; // 늦게 띄우는 사이에 지웠거나 바뀐 안내는 띄우지 않는다.
  function whenShown(show) {
    if (!build()) return;
    if (owner.isConnected !== false) show();
    else setTimeout(() => { if (owner.isConnected) show(); }, 0);
  }
  const say = (text, tone) => {
    if (!text) { clear(); return; }
    const turn = ++latest;
    whenShown(() => { if (turn !== latest) return; message = {text, tone, from}; paint(); });
  };
  function clear(tone) {
    if (!tone) latest++;
    if (message?.from !== from || (tone && message.tone !== tone)) return;
    message = null;
    paint();
  }
  return {
    ok:text => say(text, 'ok'),
    bad:text => say(text, 'bad'),
    info:text => say(text, 'info'),
    busy:text => say(text, 'busy'),
    clear,
    undo(text, run) { whenShown(() => { undo = {text, run, from}; paint(); }); },
    endUndo() {
      if (undo?.from !== from) return;
      undo = null;
      paint();
    },
  };
}
