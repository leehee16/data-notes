import {brandSymbol} from '../app/design/brand-symbol';
// Every interpolated label and destination below is defined here, never taken from a request.
export function siteHeader(active) {
  // Workspace pages only open after sign-in, so their last link is the workspace, not 로그인.
  const workspacePage = typeof active === 'string' && !['홈', '전체 글', '로그인'].includes(active);
  const destinations = [['홈', '/'], ['전체 글', '/notes/'], workspacePage ? ['작업공간', '/workspace/'] : ['로그인', '/admin/']];
  const links = destinations.map(([label, path]) => {
    const current = label === active || (workspacePage && label === '작업공간') ? ' aria-current="page"' : '';
    const text = active === '로그인' && label === active
      ? '<span class="signed-out">로그인</span><span class="signed-in">임시글 관리</span>'
      : label;
    // 로그인한 브라우저에서는 public/auth-nav.js가 이 링크를 작업공간 아이콘으로 바꾼다.
    const auth = label === '로그인' && active !== '로그인' ? ' data-auth-link' : '';
    return `<a class="nav-link" href="${path}"${current}${auth}>${text}</a>`;
  }).join('');
  // 홈에서는 로고 옆에 인사하는 말풍선을 둔다(화면만, 뒤에 에이전트 없음).
  const greeting = active === '홈'
    ? `<p class="greeting" role="note"><svg class="greeting-shape" viewBox="0 0 120 50" preserveAspectRatio="none" aria-hidden="true" focusable="false"><path d="M15,6.5 C38,3 78,5.5 107,3.8 C114.5,3.6 117.2,8.5 116.6,15.5 C117.8,25 115.6,33 116.3,40.5 C116,46.2 110.5,47.6 101.5,46.4 C76,47.8 44,44.6 20.5,46.9 C14.2,47.4 12.1,43 12.6,37.2 L12.3,31.5 L2.8,27.6 L12.4,21.2 C11.2,14.6 10.4,7.4 15,6.5 Z"/></svg><span>안녕하세요</span></p>`
    : '';
  return `<a class="skip" href="#content">본문으로 건너뛰기</a><header class="masthead"><div class="bar wrap">
    <div class="brand-hello"><a class="brand" aria-label="홈" href="/">${brandSymbol({size:42, motion:'repeat', trackPointer:true})}</a>${greeting}</div>
    <nav aria-label="주 메뉴">${links}</nav></div></header>`;
}
