// 앱(Claude, ChatGPT 등)이 작업공간 MCP에 이어지려고 할 때 열리는 화면. Supabase Auth의 OAuth 서버가 ?authorization_id=를 달아 보낸다.
// 하는 일은 admin/oauth-consent.js에 있다. Supabase는 Site URL(https://hojinlee.com)에서 온 허용만 받는다.
const escape = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);

export function renderConsent(settings) {
  const authOrigin = new URL(settings.url).origin;
  return new Response(`<!doctype html><html lang="ko"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow">
<title>계정 연결</title><link rel="icon" href="/favicon.svg">
<script src="/theme.js"></script><link rel="stylesheet" href="/admin-assets/editor.css"><link rel="stylesheet" href="/oauth-consent.css">
<script type="module" src="/admin-assets/oauth-consent.js"></script>
</head><body data-url="${escape(settings.url)}" data-key="${escape(settings.publishable_key)}">
<main class="consent"><p class="consent-site">hojinlee.com</p>
<form class="surface" id="login" hidden><h1>로그인</h1>
<label class="field">이메일<input class="control" name="email" type="email" autocomplete="username" autocapitalize="none" spellcheck="false" required></label>
<label class="field">비밀번호<input class="control" name="password" type="password" autocomplete="current-password" required></label>
<button class="button button-primary">로그인</button></form>
<section class="surface" id="grant" hidden><h1 id="account"></h1><p class="consent-with">이 계정으로 연결해요</p>
<dl><div><dt>연결할 앱</dt><dd id="app"></dd></div><div id="access-row"><dt>글</dt><dd id="access"></dd></div><div id="worklog-row"><dt>작업일지</dt><dd id="worklog"></dd></div></dl>
<button class="button button-primary" type="button" id="allow">허용</button>
<button class="button" type="button" id="switch">다른 계정으로 로그인</button></section>
<section class="surface" id="handoff" hidden><h1>연결 승인 완료</h1>
<p class="consent-with">같은 기기에서는 앱으로 돌아가고, 다른 기기에서는 주소를 복사해 연결 중인 앱에 붙여넣으세요.</p>
<label class="field">콜백 주소<input class="control" id="callback" type="text" readonly autocomplete="off" spellcheck="false"></label>
<button class="button button-primary" type="button" id="copy-callback">주소 복사</button>
<button class="button" type="button" id="open-callback">앱으로 돌아가기</button></section>
<p class="status" id="note" role="status"></p></main></body></html>`, {headers:{
    'Content-Type':'text/html; charset=utf-8','Cache-Control':'private, no-store','X-Robots-Tag':'noindex, nofollow','Referrer-Policy':'no-referrer',
    'Content-Security-Policy':`default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self'; connect-src ${authOrigin}; base-uri 'none'; frame-ancestors 'none'; form-action 'none'`,
  }});
}
