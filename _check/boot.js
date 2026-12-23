const R=document.currentScript.src.replace(/_check.*/,''),H=decodeURIComponent(document.currentScript.src.split('#')[1]??''),[mode,wd,ht,zoom,...names]=H.split(',');
if(mode==='sheet'){document.write('<body style="margin:0;background:#444;font:11px sans-serif;color:#fff"><div style="display:flex;flex-wrap:wrap;gap:6px"></div>');const box=document.querySelector('div');
for(const n of names){const f=document.createElement('iframe'),w=document.createElement('div');w.style.cssText=`width:${wd*zoom}px;height:${ht*zoom}px;overflow:hidden`;f.style.cssText=`width:${wd}px;height:${ht}px;border:0;transform:scale(${zoom});transform-origin:0 0`;
f.srcdoc='<!doctype html><script src="'+R+'_check/boot.js#'+n+'"><\/script>';w.append(f);box.append(w)}}
else 
document.write(`<script type="importmap">{"imports":{"${R}admin/design/":"${R}app/design/"}}<\/script>`+['app/theme.css', 'app/design/parts.css', 'admin/workspace.css', 'admin/features/dashboard/dashboard.css', 'admin/features/clipboard/clipboard.css', 'admin/features/tracker/tracker.css', 'admin/features/parcels/parcels.css', 'admin/features/items/items.css', 'admin/features/timeline/timeline.css', 'admin/features/purchases/purchases.css', 'admin/features/collection/collection.css', 'admin/features/editor/editor.css', 'admin/features/home/home.css'].map(f=>`<link rel="stylesheet" href="${R}${f}">`).join('')+
`<header class="masthead" style="padding:.6rem 1rem;display:flex;gap:.6rem;align-items:center"><a class="brand-hello" style="flex:none;width:42px;height:42px;border:1px solid #888;border-radius:50%"></a><span id="nav" style="margin-left:auto;font-size:11px;color:#888"></span></header>
<main class="wrap personal-workspace"><div class="workspace-main"><div class="workspace-view" id="v"></div></div></main><template id="draft-panel-template"><p class="status" id="draft-status" role="status"></p><h2 id="draft-list-title">내 임시글</h2><ul id="list"></ul><button class="button" id="fresh">새 글</button><form class="surface" id="editor" hidden><fieldset><legend class="quota-sr-only">글 편집</legend><label class="field">제목<input class="control" name="title" maxlength="200" required></label><div class="draft-taxonomy-fields">  <label class="field">주제<input class="control" name="category" placeholder="예: 홈서버"></label>  <label class="field">태그 (쉼표로 구분)<input class="control" name="tags" maxlength="600" placeholder="예: 서피스, Ubuntu, Docker"></label></div><label class="field">Markdown 본문<textarea class="control" rows="12" name="body"></textarea></label><button class="button button-primary" id="save" type="submit">임시저장</button><span id="save-status" class="status" role="status" aria-atomic="true"></span><button class="button" type="button" id="publish">저장한 버전 발행</button><span id="publish-status" class="status" role="status"></span></fieldset><h2>미리보기</h2><article id="preview"></article></form></template>
<script type="module">
import {fakeClient} from '${R}_check/fake.js';
const B='${R}admin/features/',href=k=>'#'+k,fail={};let c=fakeClient({fail}),view;window.fail=fail;const H='${H}';
const pages={
clip:async()=>(await import(B+'clipboard/view.js')).mountClipboardView({client:c,owner:'me',hrefOf:href}),
conn:async()=>(await import(B+'collection/view.js')).mountCollection({client:c,owner:'me',params:new URLSearchParams('view=connectors')}),
parcel:async()=>(await import(B+'parcels/parcel-tracker.js')).mountParcelTracker(c),
garden:async()=>(await import(B+'tracker/record-garden.js')).mountRecordGarden(c,null),
set:async()=>(await import(B+'tracker/activity-tracker.js')).mountActivityTracker(c,c.db.trackers[0].id),
draft:async()=>(await import(B+'editor/view.js')).mountEditor({client:c,owner:'me',label:'글 관리'}),
home:async()=>(await import(B+'home/home-manager.js')).mountHomeManager(c),
items:async()=>(await import(B+'items/items.js')).mountItems(c),
dash:async()=>{const features=(await Promise.all(['clipboard','collection'].map(async n=>(await import(B+n+'/index.js')).default)));return (await import(B+'dashboard/view.js')).mountDashboard({client:c,owner:'me',hrefOf:href,features})},
};
const v=document.querySelector('#v'),nav=document.querySelector('#nav');
const $$=(q,r=document)=>[...r.querySelectorAll(q)],wait=(ms=350)=>new Promise(r=>setTimeout(r,ms));
const btn=t=>{const d=$$('dialog[open]').at(-1)??document;return $$('button',d).find(b=>b.textContent.trim()===t||b.getAttribute('aria-label')===t||b.title===t)};
const click=async t=>{const b=typeof t==='string'?btn(t):t;if(!b)throw Error('no '+t);b.click();await wait()};
const set=(q,x)=>{const n=document.querySelector(q);n.value=x;n.dispatchEvent(new Event('input',{bubbles:true}))};
const esc=()=>document.querySelector('dialog[open]').dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));
const D='dialog[open] ';HTMLElement.prototype.focus=(f=>function(){f.call(this,{preventScroll:true})})(HTMLElement.prototype.focus);
const acts={
'clip-edit':async()=>{await click('고치기')},'clip-ask':async()=>{await click('고치기');set(D+'input','새 제목');esc();await wait()},
'clip-bad':async()=>{fail['rpc:save_clipboard_item']='x';await click('고치기');await click('저장')},'clip-undo':async()=>{await click('고치기');await click('휴지통으로')},
'clip-cat':async()=>{await click('분류 관리')},'clip-catask':async()=>{await click('분류 관리');await click('링크 지우기')},'clip-filter':async()=>{await click('필터')},'clip-trash':async()=>{await click('휴지통')},
'conn-edit':async()=>{await click('쿠팡 파일')},'conn-bad':async()=>{await click('커넥터 추가');await click('저장')},
'parcel-track':async()=>{await click($$('.parcel-main')[1])},'parcel-choose':async()=>{await click($$('.parcel-main')[0])},
'garden-edit':async()=>{await click('운동의 달리기 고치기')},'garden-group':async()=>{await click('+ 카테고리')},'garden-manage':async()=>{scrollTo(0,9999);for(const d of $$('details'))d.open=true},
'set-open':async()=>{for(const d of $$('details'))d.open=true;scrollTo(0,9999)},'set-edit':async()=>{await click('운동 고치기')},'set-ask':async()=>{await click($$('.tracker-view .tracker-rows button')[0])},
'draft-meta':async()=>{await click($$('.draft-row-actions button')[0])},'draft-write':async()=>{await click($$('button').find(b=>b.textContent==='서피스에 우분투 올리기')??$$('.draft-row-main button')[0]);await wait(900)},'draft-ask':async()=>{await click($$('button').find(b=>b.textContent==='서피스에 우분투 올리기')??$$('.draft-row-main button')[0]);await wait(900);const t=document.querySelector('#editor [name=title]');t.value='바꾼 제목';t.dispatchEvent(new Event('input',{bubbles:true}));await click('목록으로')},
'clip-swipe':async()=>{document.querySelector('.ui-swipe-track').scrollLeft=0},'draft-undo':async()=>{await click($$('.draft-row-actions button')[1])},
'dash-edit':async()=>{await click('대시보드 편집')},
};
async function go(k){try{view?.dispose?.();view=await pages[k.split('-')[0]]();v.replaceChildren(view.element);view.show?.();await wait(H.startsWith('draft')?2200:700);await acts[k]?.()}catch(e){v.append(e.stack)}}
nav.textContent=H;go(H);
<\/script>`);
