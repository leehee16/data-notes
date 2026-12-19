import { brandSymbol } from '../app/design/brand-symbol';

const keyIcon = '<svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M15.5 4.5a5 5 0 0 0-4.7 6.7L4 18v3h3v-2h2v-2h2l2.8-2.8a5 5 0 1 0 1.7-9.7Z"/><path d="M16 9h.01"/></svg>';

export function renderLoginLayoutPreview({ knownBrowser = false } = {}) {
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
    <div class="login-brand">${brandSymbol({size:150, motion:'repeat',trackPointer:true})}</div>
    <div class="login-actions">
      <div class="passkey-wrap">
        <button class="passkey-action" type="button" aria-label="패스키로 로그인">${keyIcon}</button>
        <span class="known-browser-dot" role="img" aria-label="기억된 브라우저" title="기억된 브라우저"${knownBrowser ? '' : ' hidden'}></span>
      </div>
      <button class="one-time-action" type="button">일회용 로그인</button>
      <p id="login-note" class="login-note" role="status"></p>
    </div>
  </main>
</body></html>`;
  return new Response(html,{headers:{
    'Content-Type':'text/html; charset=utf-8','Cache-Control':'private, no-store',
    'X-Robots-Tag':'noindex, nofollow','Referrer-Policy':'no-referrer',
    'Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'; connect-src 'none'"
  }});
}
