const escape = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);

// AI 계정이 들어오는 입구. 메일로 받은 일회용 코드로 로그인한다. 어떤 계정이 들어올 수 있는지는 admin/mail-login.js가 확인한다.
export function renderMailLogin(settings) {
  const authOrigin = new URL(settings.url).origin;
  if (new URL(authOrigin).protocol !== 'https:') throw new Error('Unexpected authentication origin.');
  return new Response(`<!doctype html><html lang="ko"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow">
<title>AI 로그인</title><link rel="icon" href="/favicon.svg">
<script src="/theme.js"></script><link rel="stylesheet" href="/admin-assets/editor.css"><link rel="stylesheet" href="/face-login.css">
<script type="module" src="/admin-assets/mail-login.js"></script>
</head><body class="login-preview" data-url="${escape(settings.url)}" data-key="${escape(settings.publishable_key)}">
<a class="login-home" href="/admin/" aria-label="로그인 화면으로"><svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 12H5m7 7-7-7 7-7"/></svg></a>
<main class="login-grid mail-login"><h1>AI 로그인</h1>
<form id="mail-form"><label class="field">이메일<input class="control" name="email" type="email" autocomplete="username" autocapitalize="none" spellcheck="false" required></label>
<button class="button" type="submit">코드 받기</button></form>
<form id="code-form" hidden><label class="field">메일로 받은 코드<input class="control" name="code" autocomplete="one-time-code" autocapitalize="none" spellcheck="false" required></label>
<button class="button button-primary" type="submit">로그인</button></form>
<p id="login-note" class="login-note" role="status"></p></main></body></html>`, {headers:{
    'Content-Type':'text/html; charset=utf-8','Cache-Control':'private, no-store','X-Robots-Tag':'noindex, nofollow',
    'Referrer-Policy':'no-referrer',
    'Content-Security-Policy': `default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src ${authOrigin}; base-uri 'none'; frame-ancestors 'none'; form-action 'none'`
  }});
}
