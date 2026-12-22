// 로그인한 브라우저(작업공간 세션이 저장된 곳)에서는 헤더의 "로그인"을 작업공간 아이콘으로 바꾼다.
// 세션 키는 admin/auth-session.js의 authStorageKey와 같다.
const sessionKey = 'data-notes-admin';
const icon = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/></svg>';

function signedIn() {
  return [localStorage, sessionStorage].some(store => {
    try { return Boolean(store.getItem(sessionKey)); } catch { return false; }
  });
}

function apply() {
  if (!signedIn()) return;
  for (const link of document.querySelectorAll('a[data-auth-link]:not([data-auth-swapped])')) {
    link.href = '/workspace/';
    link.innerHTML = icon;
    link.setAttribute('aria-label', '작업공간');
    link.title = '작업공간';
    link.dataset.authSwapped = '';
  }
}

apply();
// 페이지 사이를 옮겨 헤더가 다시 그려져도 바꾼 상태를 유지한다.
new MutationObserver(apply).observe(document.body, {childList:true, subtree:true});
