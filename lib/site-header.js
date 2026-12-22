import {brandSymbol} from '../app/design/brand-symbol';
// Every interpolated label and destination below is defined here, never taken from a request.
export function siteHeader(active) {
  // Workspace pages only open after sign-in, so their last link is the workspace, not 로그인.
  const workspacePage = typeof active === 'string' && !['홈', '전체 글', '로그인'].includes(active);
  const destinations = [['홈', '/'], ['전체 글', '/notes/'], ['작업공간', workspacePage ? '/workspace/' : '/admin/']];
  // 작업공간은 로그인해야 열리므로, 로그인 전에는 이름 뒤에 자물쇠를 붙인다.
  // 로그인한 브라우저에서는 public/auth-nav.js가 자물쇠를 떼고 /workspace/로 바꾼다.
  const lock = '<svg class="nav-lock" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><rect x="4.5" y="10.5" width="15" height="10" rx="2.2"/><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3"/></svg><span class="sr">로그인 필요</span>';
  const links = destinations.map(([label, path]) => {
    const workspace = label === '작업공간';
    const current = label === active || (workspace && (workspacePage || active === '로그인')) ? ' aria-current="page"' : '';
    const text = workspace && active === '로그인'
      ? `<span class="signed-out">작업공간${lock}</span><span class="signed-in">임시글 관리</span>`
      : workspace && !workspacePage ? `작업공간${lock}` : label;
    const auth = workspace && !workspacePage && active !== '로그인' ? ' data-auth-link' : '';
    return `<a class="nav-link" href="${path}"${current}${auth}>${text}</a>`;
  }).join('');
  // 홈에서는 로고 옆에 인사하는 말풍선과 답장 입력칸을 둔다(화면만, 뒤에 에이전트 없음, 보내는 곳 없음).
  // 말풍선은 입력칸의 label이라 누르면 입력칸으로 간다.
  const greeting = active === '홈'
    ? `<label class="greeting" for="greeting-reply"><svg class="greeting-shape" viewBox="0 0 120 50" preserveAspectRatio="none" aria-hidden="true" focusable="false"><path d="M15,6.5 C38,3 78,5.5 107,3.8 C114.5,3.6 117.2,8.5 116.6,15.5 C117.8,25 115.6,33 116.3,40.5 C116,46.2 110.5,47.6 101.5,46.4 C76,47.8 44,44.6 20.5,46.9 C14.2,47.4 12.1,43 12.6,37.2 L12.3,31.5 L2.8,27.6 L12.4,21.2 C11.2,14.6 10.4,7.4 15,6.5 Z"/></svg><span>안녕하세요</span></label><span class="greeting-reply"><svg class="greeting-reply-shape" viewBox="0 0 120 40" preserveAspectRatio="none" aria-hidden="true" focusable="false"><path d="M7.5,4.2 C34,2.4 80,4.8 112.4,3.1 C116.6,3.2 117.6,7.4 117.1,13 C117.8,20 116.4,27 116.9,32.6 C116.8,36.6 113.6,37.4 108.8,36.8 C76,37.9 40,35.8 9.6,37.1 C5.1,37.2 3.2,34.6 3.5,30.2 C4.1,24 2.8,17 3.4,10.8 C3.6,6.4 4.6,4.4 7.5,4.2 Z"/></svg><input id="greeting-reply" type="text" aria-label="답장" placeholder="답장하기" autocomplete="off"></span>`
    : '';
  return `<a class="skip" href="#content">본문으로 건너뛰기</a><header class="masthead"><div class="bar wrap">
    <div class="brand-hello"><a class="brand" aria-label="홈" href="/">${brandSymbol({size:42, motion:'repeat', trackPointer:true})}</a>${greeting}</div>
    <nav class="site-nav" aria-label="주 메뉴">${links}</nav></div></header>`;
}
