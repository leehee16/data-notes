// 로그인한 브라우저(작업공간 세션이 저장된 곳)에서는 헤더 "작업공간" 뒤의 자물쇠를 떼고 바로 작업공간으로 가게 한다.
// 세션 키는 admin/auth-session.js의 authStorageKey와 같다.
const sessionKey = 'data-notes-admin';

function signedIn() {
  return [localStorage, sessionStorage].some(store => {
    try { return Boolean(store.getItem(sessionKey)); } catch { return false; }
  });
}

function apply() {
  if (!signedIn()) return;
  for (const link of document.querySelectorAll('a[data-auth-link]:not([data-auth-swapped])')) {
    link.href = '/workspace/';
    link.querySelectorAll('.nav-lock, .nav-lock + .sr').forEach(node => node.remove());
    link.dataset.authSwapped = '';
  }
}

apply();
// 페이지 사이를 옮겨 헤더가 다시 그려져도 바꾼 상태를 유지한다.
new MutationObserver(apply).observe(document.body, {childList:true, subtree:true});
