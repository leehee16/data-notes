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
  const search = active === '홈'
    ? `<form class="search" action="/notes/" role="search"><input class="control" aria-label="글 검색" type="search" name="q" placeholder="글 제목이나 설명으로 검색"><button class="button">검색</button></form>`
    : '';
  return `<a class="skip" href="#content">본문으로 건너뛰기</a><header class="masthead"><div class="bar wrap">
    <a class="brand" aria-label="홈" href="/">${brandSymbol({size:42, motion:'repeat', trackPointer:true})}</a>
    ${search}<nav aria-label="주 메뉴">${links}</nav></div></header>`;
}
