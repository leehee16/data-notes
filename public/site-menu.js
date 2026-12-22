// 휴대폰 헤더의 세 줄 버튼: 누르면 손그림 칸에 홈·전체 글·작업공간이 아래로 펼쳐지고,
// 버튼을 다시 누르거나 Esc·바깥을 누르면 닫힌다.
function toggle(slot, show) {
  const menu = slot.querySelector('.site-menu');
  const button = slot.querySelector('.menu-open');
  const hadFocus = menu.contains(document.activeElement);
  menu.hidden = !show;
  button.setAttribute('aria-expanded', String(show));
  if (!show && hadFocus) button.focus();
}

document.addEventListener('click', event => {
  const button = event.target.closest('.menu-open');
  for (const slot of document.querySelectorAll('.menu-slot')) {
    if (button && slot.contains(button)) toggle(slot, slot.querySelector('.site-menu').hidden);
    else if (!slot.contains(event.target)) toggle(slot, false);
  }
});

document.addEventListener('keydown', event => {
  if (event.key === 'Escape') document.querySelectorAll('.menu-slot').forEach(slot => toggle(slot, false));
});
