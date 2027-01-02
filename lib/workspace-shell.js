import { siteHeader } from './site-header';
import { readFile } from 'node:fs/promises';
import { Liquid } from 'liquidjs';
import { publicSettings } from './settings';

const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);

export async function renderWorkspace(title = '작업공간', {compose = false} = {}) {
  const [settings, template] = await Promise.all([
    publicSettings(), readFile(process.cwd() + '/admin/index.html', 'utf8'),
  ]);
  const panel = template.split('<!--draft-panel-start-->')[1]?.split('<!--draft-panel-end-->')[0];
  if (!panel) throw new Error('Draft form template missing.');
  const draftMarkup = await new Liquid().parseAndRender(panel, {site:{workspace_panel:true}});
  return new Response(`<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><meta name="referrer" content="no-referrer">
<title>${escape(title)}</title>
<link rel="icon" href="/favicon.svg">
<script src="/theme.js"></script>
<link rel="stylesheet" href="/admin-assets/editor.css">
<link rel="stylesheet" href="/admin-assets/workspace.css">
</head>
<body${compose ? '' : ' class="workspace-page"'} data-url="${escape(settings?.url)}" data-key="${escape(settings?.publishable_key)}">
${compose ? '' : siteHeader(title)}
<main class="wrap personal-workspace${compose ? ' compose-page' : ''}" id="content" tabindex="-1">
<p id="access-status" role="status">${compose ? '작성기를 여는 중…' : ''}</p>
<noscript><a href="/admin/">로그인 화면으로</a></noscript>
<div id="private-workspace" hidden></div>
<template id="draft-panel-template">${draftMarkup}</template>
</main>
${compose ? '' : '<script type="module" src="/brand-gaze.js"></script><script type="module" src="/site-menu.js"></script>'}
<script type="module" src="/visit-events.js"></script>
<script type="module" src="/admin-assets/design/fade.js"></script>
<script type="module" src="/admin-assets/${compose ? 'compose' : 'workspace'}.js"></script>
<script>window.si=window.si||function(){(window.siq=window.siq||[]).push(arguments)};</script>
<script defer src="/_vercel/speed-insights/script.js"></script>
</body></html>`,{headers:{
    'Content-Type':'text/html; charset=utf-8','Cache-Control':'private, no-store',
    'Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex',
  }});
}
