import {dot as colorDot,el,empty} from '../../design/ui.js';
import {canWrite} from '../../auth-session.js';

// 기록 잔디 화면과 대시보드 카드가 같이 쓰는 트래커 색·한 칸, 그리고 대시보드의 '오늘 체크'.
export const colorKeys=['green','blue','violet','orange','pink','teal','red','slate'];
// 색 값은 공통 부품(design/parts.css)의 --series-* 토큰이다. 이름으로 넘겨서 밝은 화면과 어두운 화면이 각자 값을 쓴다. 저장되는 값은 색 이름.
export function trackerPalette(){return colorKeys.map(key=>'var(--series-'+key+')')}
export function pickColor(palette,key,index=0){const i=colorKeys.indexOf(key);return palette[i>-1?i:index%palette.length]}
// 같은 카테고리의 트래커는 같은 색을 밝기만 달리한다. 밝은 화면에서는 섞는 두 색이 서로 바뀐다.
export function shade(color,index){
 const amount=[0,27,-18,42,-27,13][index%6];
 return amount?'color-mix(in srgb, '+color+', var('+(amount>0?'--series-lift':'--series-sink')+') '+Math.abs(amount)+'%)':color;
}

const make=el;

// 트래커 한 칸. 단위가 있으면 이름 옆에 그날 합계와 − + (+ 한 번은 규모만큼, 예전 기록은 1).
// 단위가 없으면 '했음/안 함' 체크 하나. editable이 false면(read 권한) 버튼을 감춘다.
export function trackChip({name,color,unit},saved,editable=true){
 const row=make('div',null,'track'),head=make('span',null,'track-name'),text=make('span',null,'track-text');
 text.append(make('span',name));
 head.append(colorDot(color),text);
 const sign=(txt,label)=>{const b=make('button',txt,'ui-toggle');b.type='button';b.setAttribute('aria-label',label);return b};
 row.append(head);
 if(!unit){
  if(!editable){
   if(saved.length)row.append(make('span','했음','ui-tag track-state'));
   return {row};
  }
  const done=sign(saved.length?'✓':'',name+' 했음');
  done.classList.add('track-done');done.setAttribute('aria-pressed',String(saved.length>0));
  row.append(done);
  return {row,done};
 }
 const sum=saved.reduce((total,r)=>total+(r.amount??1),0);
 text.append(make('span',saved.length?sum.toLocaleString('ko-KR')+unit:'','track-total'));
 if(!editable)return {row};
 const minus=sign('−',name+' 한 번 빼기'),plus=sign('+',name+' 한 번 더하기');
 // 규모가 얼마든 그날 입력이 있으면 +를 '했음' 체크와 같은 초록으로 보인다.
 if(saved.length)plus.classList.add('track-on');
 row.append(minus,plus);
 return {row,minus,plus};
}

const seoulDay=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'});
const today=()=>{const p=Object.fromEntries(seoulDay.formatToParts(new Date()).map(x=>[x.type,x.value]));return p.year+'-'+p.month+'-'+p.day};
const check=res=>{if(res.error)throw res.error;return res.data??[]};

// 대시보드 카드 본문: 카테고리 하나의 트래커를 오늘 날짜로 바로 더하고 뺀다. 처음 읽기는 load()를 부른 쪽이 맡는다.
// access: 트래커 메뉴 권한(read면 보기만 하고 햇음·+ 버튼을 감춘다).
export function todayChecks({client,trackerId,signal,notice,access}){
 const editable=canWrite(access);
 const element=make('div',null,'tracker-today'),date=make('p'),list=make('div',null,'track-list');
 element.append(date,list);
 let writing=false;
 async function load(){
  const day=today();
  const [roots,categories,entries]=await Promise.all([
   client.schema('tracker').from('trackers').select('id,color').is('parent_tracker_id',null).order('name').order('id').abortSignal(signal),
   client.schema('tracker').from('categories').select('id,name,archived_at,unit,unit_price').eq('tracker_id',trackerId).order('name').order('id').abortSignal(signal),
   client.schema('tracker').from('entries').select('id,category_id,source_id,amount').eq('tracker_id',trackerId).eq('record_date',day).order('created_at').order('id').abortSignal(signal),
  ]).then(results=>results.map(check));
  if(signal?.aborted)return;
  const palette=trackerPalette(),index=roots.findIndex(r=>r.id===trackerId);
  const color=pickColor(palette,roots[index]?.color,Math.max(0,index));
  date.textContent='오늘 · '+new Intl.DateTimeFormat('ko-KR',{month:'long',day:'numeric',weekday:'short',timeZone:'UTC'}).format(new Date(day+'T00:00:00Z'));
  const rows=categories.map((c,i)=>({...c,color:shade(color,i)})).filter(c=>!c.archived_at).map(c=>{
   const saved=entries.filter(r=>r.category_id===c.id),last=saved.filter(r=>!r.source_id).at(-1)??saved.at(-1);
   const {row,minus,plus,done}=trackChip({name:c.name,color:c.color,unit:c.unit},saved,editable);
   const add=amount=>async()=>check(await client.schema('tracker').from('entries').insert({tracker_id:trackerId,category_id:c.id,record_date:day,amount}).abortSignal(signal));
   const on=(button,sign,work)=>{button.dataset.key=c.id+sign;button.onclick=()=>void write(button,day,work)};
   if(done){
    // 끄면 저절로 들어온 것까지 오늘 기록을 모두 지운다.
    on(done,'✓',saved.length?async()=>check(await client.schema('tracker').from('entries').delete().eq('record_date',day).eq('category_id',c.id).abortSignal(signal)):add(1));
   }else if(minus){
    minus.disabled=!last;
    on(minus,'−',async()=>check(await client.schema('tracker').from('entries').delete().eq('record_date',day).eq('id',last.id).abortSignal(signal)));
    on(plus,'+',add(c.unit_price??1));
   }
   return row;
  });
  list.replaceChildren(...(rows.length?rows:[empty('아직 트래커가 없어요.')]));
 }
 async function write(control,day,work){
  if(!editable||writing||signal?.aborted)return;
  writing=true;
  for(const b of list.querySelectorAll('button'))b.disabled=true;
  try{
   // 날짜가 바뀐 채 열려 있던 카드면 쓰지 않고 오늘 것을 다시 읽는다.
   if(day===today())await work();
  }catch{if(!signal?.aborted)notice.bad('저장하지 못했어요. 다시 눌러 주세요.')}
  try{await load()}
  catch{if(!signal?.aborted)notice.bad('기록을 불러오지 못했어요. 새로고침해 주세요.')}
  finally{writing=false}
  list.querySelector('[data-key="'+control.dataset.key+'"]')?.focus({preventScroll:true});
 }
 return {element,load};
}
