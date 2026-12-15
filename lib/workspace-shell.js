import { siteHeader } from './site-header';
import { readFile } from 'node:fs/promises';
import { Liquid } from 'liquidjs';
import { publicSettings, publicationSettings } from './settings';

const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);

export async function renderWorkspace(title = '작업공간', {compose = false} = {}) {
  const [settings, template, publication] = await Promise.all([
    publicSettings(), readFile(process.cwd() + '/admin/index.html', 'utf8'), publicationSettings(),
  ]);
  const panel = template.split('<!--draft-panel-start-->')[1]?.split('<!--draft-panel-end-->')[0];
  if (!panel) throw new Error('Draft form template missing.');
  const draftMarkup = await new Liquid().parseAndRender(panel, {site:{workspace_panel:true,preview_publication:Boolean(publication)}});
  return new Response(`<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><meta name="referrer" content="no-referrer">
<title>${escape(title)}</title>
<link rel="icon" href="/data-notes/favicon.svg">
<link rel="stylesheet" href="/data-notes/admin-assets/editor.css">
<link rel="stylesheet" href="/data-notes/admin-assets/workspace.css">
</head>
<body data-url="${escape(settings?.url)}" data-key="${escape(settings?.publishable_key)}">
${compose ? '' : siteHeader(title)}
<main class="wrap personal-workspace${compose ? ' compose-page' : ''}" id="content" tabindex="-1">
<p id="access-status" role="status">${compose ? '작성기를 여는 중…' : '로그인 상태를 확인하고 있습니다.'}</p>
<noscript><a href="/data-notes/admin/">로그인 화면으로</a></noscript>
<div id="private-workspace" hidden></div>
<template id="draft-panel-template">${draftMarkup}</template>
</main>
${compose ? '' : '<script type="module" src="/data-notes/brand-gaze.js"></script>'}
<script type="module" src="/data-notes/admin-assets/${compose ? 'compose' : 'workspace'}.js"></script>
</body></html>`,{headers:{
    'Content-Type':'text/html; charset=utf-8','Cache-Control':'private, no-store',
    'Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex',
  }});
}
