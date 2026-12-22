// 홈 헤더의 꿈틀이 칸(details.greeting-menu): 열면 상자가 그 칸을 덮으며 커진다.
// 상자가 칸을 덮으므로 바깥을 누르거나 Esc로 닫고, 닫을 때는 줄어드는 움직임을 보인 뒤 닫는다.
const still = matchMedia('(prefers-reduced-motion: reduce)');

function close(menu) {
  if (!menu.open || menu.classList.contains('closing')) return;
  if (still.matches) { menu.open = false; return; }
  menu.classList.add('closing');
  setTimeout(() => { menu.open = false; menu.classList.remove('closing'); }, 200);
}

document.addEventListener('toggle', event => {
  const menu = event.target;
  if (menu instanceof HTMLDetailsElement && menu.classList.contains('greeting-menu')) menu.dataset.seen = '';
}, true);

document.addEventListener('click', event => {
  for (const menu of document.querySelectorAll('details.greeting-menu[open]')) {
    if (!menu.contains(event.target)) close(menu);
    else if (event.target.closest('summary') && menu.open) { event.preventDefault(); close(menu); }
  }
});

document.addEventListener('keydown', event => {
  if (event.key !== 'Escape') return;
  for (const menu of document.querySelectorAll('details.greeting-menu[open]')) {
    close(menu);
    menu.querySelector('summary')?.focus();
  }
});

// 말풍선 말이 잘렸을 때만(…로 끝날 때) 펼친 상자 맨 위에 전체 말을 작고 옅게 한 번 보인다.
function markCut() {
  for (const text of document.querySelectorAll('.greeting-text')) {
    const menu = text.closest('.brand-hello')?.querySelector('.greeting-menu');
    if (menu) menu.toggleAttribute('data-cut', text.scrollWidth > text.clientWidth + 1);
  }
}
markCut();
addEventListener('resize', markCut);
new MutationObserver(markCut).observe(document.body, {childList: true, subtree: true});
