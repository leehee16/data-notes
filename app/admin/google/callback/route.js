import { publicSettings } from '../../../../lib/settings';
import { callbackForRequest } from '../../../../lib/google-login';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  const callback = callbackForRequest(request);
  const settings = callback ? await publicSettings() : null;
  const config = JSON.stringify(settings).replace(/</g, '\\u003c');
  // Strip the code before importing modules or rendering links; keep it in this closure only.
  const html = `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="no-referrer"><title>Google 로그인 · 데이터 작업 노트</title>
<script>
(() => {
  const params = new URLSearchParams(location.search);
  const codes = params.getAll('code');
  const code = location.origin + location.pathname === ${JSON.stringify(callback)} && codes.length === 1 && !params.has('error') && !location.hash ? codes[0] : '';
  history.replaceState(null, '', location.pathname);
  document.addEventListener('DOMContentLoaded', async () => {
    try {
      const { finishGoogleLogin } = await import('/data-notes/admin-assets/google-callback.js');
      await finishGoogleLogin(code, ${config});
      location.replace('/data-notes/admin/');
    } catch {
      document.querySelector('[role=status]').dataset.state = 'error';
      document.querySelector('[role=status]').textContent = 'Google 로그인을 완료하지 못했습니다. Google로 다시 시도하거나 이메일로 로그인해 주세요.';
    }
  }, {once:true});
})();
</script><link rel="stylesheet" href="/data-notes/admin-assets/editor.css"></head>
<body><main class="wrap"><h1>Google 로그인</h1><p class="status" data-state="loading" role="status">로그인을 확인하고 있습니다.</p><a class="button" href="/data-notes/admin/">다시 로그인하기</a></main></body></html>`;
  return new Response(html, {headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex'}});
}
