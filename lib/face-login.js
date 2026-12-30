import { brandSymbol } from '../app/design/brand-symbol';

const escape = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);

export function renderFaceLogin({ settings, callback, google = false, oneTime = false }) {
  const authOrigin = new URL(settings.url).origin;
  if (new URL(authOrigin).protocol !== 'https:') throw new Error('Unexpected authentication origin.');
  const face = `<div class="login-face">
      ${brandSymbol({size:260, motion:'static', trackPointer:true})}
      <button class="face-control face-control--left" type="button" aria-label="일회용 로그인" data-action="one-time"><span aria-hidden="true">일회용 로그인</span></button>
      <button class="face-control face-control--right" type="button" aria-label="패스키 로그인" data-action="sign-in"><span aria-hidden="true">패스키 로그인</span></button>
    </div>`;
  const methods = google
    ? `<button class="button" type="button" data-action="google">Google로 계속</button><a class="face-login-method" href="/admin/?method=email${oneTime ? '&session=once' : ''}">이메일로 로그인</a><a class="face-login-method" href="/admin/">패스키 로그인으로 돌아가기</a>`
    : `<a id="login-method-link" class="face-login-method" href="/admin/?method=google">처음이신가요?</a>`;
  return new Response(`<!doctype html><html lang="ko"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow">
<title>로그인</title><link rel="icon" href="/favicon.svg">
<script src="/theme.js"></script><link rel="stylesheet" href="/admin-assets/editor.css"><link rel="stylesheet" href="/face-login.css">
<script type="module" src="/admin-assets/face-login.js"></script>
</head><body class="login-preview" data-url="${escape(settings.url)}" data-key="${escape(settings.publishable_key)}" data-callback="${escape(callback)}" data-one-time="${oneTime ? 'true' : 'false'}">
<a class="login-home" href="/" aria-label="홈으로"><svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 12H5m7 7-7-7 7-7"/></svg></a>
<main class="login-grid${google ? ' face-login-google' : ''}" aria-label="로그인">${google ? '' : face}
${methods}<p id="login-note" class="login-note" role="status"></p></main></body></html>`, {headers:{
    'Content-Type':'text/html; charset=utf-8','Cache-Control':'private, no-store','X-Robots-Tag':'noindex, nofollow',
    'Referrer-Policy':'no-referrer',
    'Content-Security-Policy': `default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self'; connect-src ${authOrigin}; base-uri 'none'; frame-ancestors 'none'; form-action 'none'`
  }});
}
