import {cases} from '../cases';
import {siteHeader} from '../../../lib/site-header';
export const dynamic='force-dynamic';
export function GET(request){
 const {p,c}=cases[new URL(request.url).searchParams.get('c')??'long'];
 const rows=p.map((content,i)=>({id:'p'+i,position:i+1,content,blog_comments:c.filter(x=>x.n===i+1).map(({comment_id,n,...x})=>({id:comment_id,...x}))}));
 const draft={id:'d',title:'1%만 찾는데 왜 절반 가까이 읽을까',category:'데이터베이스',body:p.join('\n\n'),created_at:'2026-12-25T00:00:00Z',updated_at:'2026-12-25T00:00:00Z',blog_writers:{name:'Claude'}};
 return new Response(`<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/admin-assets/editor.css"><link rel="stylesheet" href="/admin-assets/workspace.css"><body>${siteHeader('작업공간')}<main class="wrap personal-workspace"><div id="m" style="max-width:54rem;margin-inline:auto"></div></main><script type="module">
import {mountReader} from '/admin-assets/features/editor/reader.js';
const draft=${JSON.stringify(draft).replaceAll('<','\\u003c')},rows=${JSON.stringify(rows).replaceAll('<','\\u003c')};let k=0;
const q=data=>{const o={select:()=>o,eq:()=>o,maybeSingle:async()=>({data}),order:async()=>({data}),insert:r=>({select:()=>({single:async()=>({data:{id:'new'+k++,quote:null,before_text:'',after_text:'',created_at:new Date().toISOString(),...r}})})})};return o;};
const reader=mountReader({from:t=>q(t==='blog_drafts'?draft:t==='blog_draft_paragraphs'?rows:null)},'o',{onBack(){}});
document.getElementById('m').append(reader.element);reader.open('d');
</script>`,{headers:{'content-type':'text/html; charset=utf-8'}});}
