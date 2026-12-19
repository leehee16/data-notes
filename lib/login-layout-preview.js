import { brandSymbol } from '../app/design/brand-symbol';

function faceWithCreases() {
  return brandSymbol({size:260, motion:'static', trackPointer:true}).replace('</svg>',
    '<g class="login-crease" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"><path d="M125.7 532.1q-.15 1.45.85 3"/><path d="M130.5 532.1q.15 1.45-.85 3"/></g></svg>');
}

export function renderLoginLayoutPreview({ knownBrowser = false, signedIn = false } = {}) {
  const disabled = signedIn ? ' disabled' : '';
  const html = `<!doctype html>
<html lang="ko"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow">
<title>로그인</title><link rel="icon" href="/favicon.svg">
<link rel="stylesheet" href="/admin-assets/editor.css">
<link rel="stylesheet" href="/login-layout-preview.css">
<script type="module" src="/login-layout-preview.js"></script>
</head><body class="login-preview">
  <a class="login-home" href="/" aria-label="홈으로"><svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 12H5m7 7-7-7 7-7"/></svg></a>
  <main class="login-grid" aria-label="로그인">
    <div class="login-face">
      ${faceWithCreases()}
      <button class="face-control face-control--left" type="button" aria-label="일회용 로그인" data-action="one-time"${disabled}><span aria-hidden="true">일회용 로그인</span></button>
      <button class="face-control face-control--right" type="button" aria-label="패스키 로그인" aria-describedby="browser-state" data-action="sign-in"${disabled}><span aria-hidden="true">패스키 로그인</span></button>
      <button class="face-control face-control--logout" type="button" aria-label="로그아웃" data-action="sign-out"${signedIn ? '' : ' hidden'}><span aria-hidden="true">로그아웃</span></button>
      <span class="login-browser-dot" aria-hidden="true"${knownBrowser ? '' : ' hidden'}></span>
      <span id="browser-state" class="login-sr">${knownBrowser ? '기억된 브라우저' : '기억되지 않은 브라우저'}</span>
    </div>
    <p id="login-note" class="login-note" role="status"></p>
  </main>
</body></html>`;
  return new Response(html,{headers:{
    'Content-Type':'text/html; charset=utf-8','Cache-Control':'private, no-store',
    'X-Robots-Tag':'noindex, nofollow','Referrer-Policy':'no-referrer',
    'Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'; connect-src 'none'"
  }});
}
