// 홈 헤더의 꿈틀이 칸(.reply-box): 누르면 같은 칸이 오른쪽·아래로 커져 칩과 빈 입력칸을 담고,
// X·Esc·바깥 누름으로 다시 작아진다. 칸이 화면 밖으로 나가지 않게 너비와 왼쪽 위치를 잰다.
const GAP = 16;

function measure(box) {
  const content = box.querySelector('.reply-content');
  const slot = box.parentElement.getBoundingClientRect();
  const width = Math.min(352, document.documentElement.clientWidth - 2 * GAP);
  const shift = Math.min(0, document.documentElement.clientWidth - GAP - slot.left - width);
  box.style.setProperty('--reply-w', width + 'px');
  box.style.setProperty('--reply-x', shift + 'px');
  // 손그림 선이 칸 끝에 걸려 잘려 보이지 않게 아래로 조금 여유를 둔다.
  box.style.setProperty('--reply-h', content.scrollHeight + 6 + 'px');
}

function open(box) {
  measure(box);
  box.dataset.open = '';
  box.dataset.seen = '';
  // 한 번 열면 꿈틀이는 멈춘다(전과 같음).
  box.querySelector('.reply-worm')?.pauseAnimations?.();
  box.querySelector('.reply-content').inert = false;
  box.querySelector('.reply-open').setAttribute('aria-expanded', 'true');
}

function close(box) {
  if (!('open' in box.dataset)) return;
  const hadFocus = box.querySelector('.reply-content').contains(document.activeElement);
  delete box.dataset.open;
  box.querySelector('.reply-content').inert = true;
  const trigger = box.querySelector('.reply-open');
  trigger.setAttribute('aria-expanded', 'false');
  if (hadFocus) trigger.focus();
}

document.addEventListener('click', event => {
  const trigger = event.target.closest('.reply-open');
  if (trigger) { open(trigger.closest('.reply-box')); return; }
  const closer = event.target.closest('.reply-close');
  for (const box of document.querySelectorAll('.reply-box[data-open]')) {
    if (closer ? box.contains(closer) : !box.contains(event.target)) close(box);
  }
});

document.addEventListener('keydown', event => {
  if (event.key === 'Escape') document.querySelectorAll('.reply-box[data-open]').forEach(close);
});

// 말풍선 말이 잘렸을 때만(…로 끝날 때) 펼친 칸 맨 위에 전체 말을 작고 옅게 한 번 보인다.
function refresh() {
  for (const text of document.querySelectorAll('.greeting-text')) {
    const box = text.closest('.brand-hello')?.querySelector('.reply-box');
    if (box) box.toggleAttribute('data-cut', text.scrollWidth > text.clientWidth + 1);
  }
  document.querySelectorAll('.reply-box[data-open]').forEach(measure);
}
refresh();
// 움직임 줄이기를 켠 기기에서는 꿈틀이를 처음부터 멈춰 둔다.
if (matchMedia('(prefers-reduced-motion: reduce)').matches) document.querySelectorAll('.reply-worm').forEach(svg => svg.pauseAnimations?.());
addEventListener('resize', refresh);
new MutationObserver(refresh).observe(document.body, {childList: true, subtree: true});
