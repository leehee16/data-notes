import {brandSymbol} from '../app/design/brand-symbol';
// Every interpolated label and destination below is defined here, never taken from a request.
export function siteHeader(active) {
  // Workspace pages only open after sign-in, so their last link is the workspace, not 로그인.
  const workspacePage = typeof active === 'string' && !['홈', '전체 글', '로그인'].includes(active);
  // 메뉴는 큰 화면·휴대폰 모두 세 줄 버튼 하나. 누르면 홈·전체 글·작업공간이 아래로 펼쳐진다(public/site-menu.js).
  const destinations = [['홈', '/'], ['전체 글', '/notes/'], ['작업공간', workspacePage ? '/workspace/' : '/admin/']];
  // 작업공간은 로그인해야 열리므로, 로그인 전에는 이름 뒤에 자물쇠를 붙인다.
  // 로그인한 브라우저에서는 public/auth-nav.js가 자물쇠를 떼고 /workspace/로 바꾼다.
  const lock = '<svg class="nav-lock" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><rect x="4.5" y="10.5" width="15" height="10" rx="2.2"/><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3"/></svg><span class="sr">로그인 필요</span>';
  const linkHtml = ([label, path]) => {
    const workspace = label === '작업공간';
    const current = label === active || (workspace && (workspacePage || active === '로그인')) ? ' aria-current="page"' : '';
    const text = workspace && active === '로그인'
      ? `<span class="signed-out">작업공간${lock}</span><span class="signed-in">임시글 관리</span>`
      : workspace && !workspacePage ? `작업공간${lock}` : label;
    const auth = workspace && !workspacePage && active !== '로그인' ? ' data-auth-link' : '';
    return `<a class="nav-link" href="${path}"${current}${auth}>${text}</a>`;
  };
  const menuLinks = destinations.map(linkHtml).join('');
  // 홈에서는 로고 옆에 인사하는 말풍선을 둔다. 말풍선 오른쪽 꿈틀이 칸을 누르면 그 칸 자체가 커져 칩 두 개와 빈 입력칸이 된다(public/greeting-menu.js).
  // 화면만 있고 뒤에 에이전트는 없으며 보내는 곳도 없다. 칩 글자는 임시다.
  const shape = (cls, box, d) => `<svg class="${cls}" viewBox="${box}" preserveAspectRatio="none" aria-hidden="true" focusable="false"><path d="${d}"/></svg>`;
  const chips = ['여긴 어떤 곳이에요?', '최근 글 보여줘']
    .map(text => `<button class="greeting-chip" type="button">${shape('hand-shape', '0 0 120 40', 'M7.5,4.2 C34,2.4 80,4.8 112.4,3.1 C116.6,3.2 117.6,7.4 117.1,13 C117.8,20 116.4,27 116.9,32.6 C116.8,36.6 113.6,37.4 108.8,36.8 C76,37.9 40,35.8 9.6,37.1 C5.1,37.2 3.2,34.6 3.5,30.2 C4.1,24 2.8,17 3.4,10.8 C3.6,6.4 4.6,4.4 7.5,4.2 Z')}<span>${text}</span></button>`).join('');
  const message = '안녕하세요';
  const greeting = active === '홈'
    ? `<p class="greeting">${shape('greeting-shape', '0 0 120 50', 'M15,6.5 C38,3 78,5.5 107,3.8 C114.5,3.6 117.2,8.5 116.6,15.5 C117.8,25 115.6,33 116.3,40.5 C116,46.2 110.5,47.6 101.5,46.4 C76,47.8 44,44.6 20.5,46.9 C14.2,47.4 12.1,43 12.6,37.2 L12.3,31.5 L2.8,27.6 L12.4,21.2 C11.2,14.6 10.4,7.4 15,6.5 Z')}<span class="greeting-text">${message}</span></p>`
      + `<div class="reply-slot"><div class="reply-box">${shape('hand-shape reply-pill', '0 0 54 38', 'M18.4,2.8 C9.6,2.4 2.6,9 2.9,19.6 C3.2,29.4 9.8,35.4 18.8,35 L35.6,35.5 C45,35.6 51.6,29.2 51.2,18.4 C50.8,8.6 44.4,2.3 35.4,3 C29.6,3.4 24,2.9 18.4,2.8 Z')}${shape('hand-shape reply-panel reply-body', '0 0 180 100', 'M14,2.6 C60,1.4 120,3.4 160,2.4 C172,2.6 177.6,8 177.2,20 C176.6,42 178,58 176.4,70 C175,90 160,97.6 136,97.2 C100,96.4 60,98.2 26,97 C10,96.6 2.6,90 3,76 C3.6,56 2.2,34 3.2,14 C3.6,6 7,2.8 14,2.6 Z')}${shape('hand-shape reply-panel reply-tail', '0 0 42 30', 'M4,27.4 C10.6,24.2 13.6,16 12.2,3.4 C17.4,11.8 24.6,20.4 35,26.8')}`
      + `<button class="reply-open" type="button" aria-label="답장하기" aria-expanded="false" aria-controls="reply-content"><svg class="reply-worm" viewBox="0 0 40 16" aria-hidden="true" focusable="false"><defs><linearGradient id="reply-worm-fade"><stop offset="0" stop-color="#000"/><stop offset=".3" stop-color="#fff"/><stop offset=".7" stop-color="#fff"/><stop offset="1" stop-color="#000"/></linearGradient><mask id="reply-worm-mask"><rect x="6" y="0" width="28" height="16" fill="url(#reply-worm-fade)"/></mask></defs><g mask="url(#reply-worm-mask)"><path class="reply-worm-line" d="M-16 8 q4 -7 8 0 t8 0 t8 0 t8 0 t8 0 t8 0 t8 0 t8 0 t8 0"/></g></svg></button>`
      + `<div class="reply-content" id="reply-content" inert><button class="reply-close" type="button" aria-label="닫기"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M5.8 6.9 C8.6 8.7 10.4 11.6 12.6 13.4 C14.2 14.9 16.1 16.2 18.1 17.6 M17.6 5.6 C15.9 7.6 14.8 9.9 12.9 11.7 C10.9 13.8 8.8 15.9 6.4 18.3"/></svg></button>`
      + `<p class="greeting-full">${message}</p><div class="greeting-chips">${chips}</div>`
      + `<span class="greeting-reply">${shape('hand-shape', '0 0 120 40', 'M7.5,4.2 C34,2.4 80,4.8 112.4,3.1 C116.6,3.2 117.6,7.4 117.1,13 C117.8,20 116.4,27 116.9,32.6 C116.8,36.6 113.6,37.4 108.8,36.8 C76,37.9 40,35.8 9.6,37.1 C5.1,37.2 3.2,34.6 3.5,30.2 C4.1,24 2.8,17 3.4,10.8 C3.6,6.4 4.6,4.4 7.5,4.2 Z')}<input type="text" aria-label="답장" autocomplete="off"></span></div></div></div>`
    : '';
  return `<a class="skip" href="#content">본문으로 건너뛰기</a><header class="masthead"><div class="bar wrap">
    <div class="brand-hello"><a class="brand" aria-label="홈" href="/">${brandSymbol({size:42, motion:'repeat', trackPointer:true})}</a>${greeting}</div>
    <div class="menu-slot"><button class="menu-open" type="button" aria-label="메뉴" aria-expanded="false" aria-controls="site-menu"><svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true" focusable="false"><path d="M4.2 6.8 C9 6 14.5 7.4 19.8 6.3 M3.8 12.2 C8.6 12.9 14.8 11.4 20.1 12.1 M4.4 17.6 C9.4 16.9 14.2 18.3 19.6 17.4"/></svg></button><nav class="site-menu" id="site-menu" aria-label="주 메뉴" hidden>${shape('hand-shape', '0 0 120 100', 'M6.5,4.2 C40,2.6 84,5 114.6,3.6 C117.2,3.8 117.8,6.6 117.4,10.8 C116.8,38 118.2,64 117,91.8 C116.9,95.6 114.8,96.6 111.4,96.2 C80,95 40,97.4 8.8,96 C5,96.1 3.4,94 3.6,89.6 C4.4,62 2.8,36 3.4,9.8 C3.5,6.2 4.3,4.4 6.5,4.2 Z')}${menuLinks}</nav></div></div></header>`;
}
