import { siteHeader } from '../../lib/site-header';
import { publicSettings } from '../../lib/settings';

export const dynamic = 'force-dynamic';
const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);

export async function GET() {
  const settings = await publicSettings();
  return new Response(`<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><meta name="referrer" content="no-referrer">
<title>작업공간</title>
<link rel="icon" href="/data-notes/favicon.svg">
<link rel="stylesheet" href="/data-notes/admin-assets/editor.css">
<link rel="stylesheet" href="/data-notes/admin-assets/workspace.css">
</head>
<body data-url="${escape(settings?.url)}" data-key="${escape(settings?.publishable_key)}">
${siteHeader('작업공간')}
<main class="wrap personal-workspace" id="content" tabindex="-1">
<p id="access-status" role="status">로그인 상태를 확인하고 있습니다.</p>
<noscript><a href="/data-notes/admin/">로그인 화면으로</a></noscript>
<div id="private-workspace" hidden></div>
</main>
<script type="module" src="/data-notes/brand-gaze.js"></script>
<script type="module" src="/data-notes/admin-assets/workspace.js"></script>
</body></html>`,{headers:{
    'Content-Type':'text/html; charset=utf-8','Cache-Control':'private, no-store',
    'Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex',
  }});
}
