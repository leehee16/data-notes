// 기록 잔디 화면과 대시보드 카드가 같이 쓰는 트래커 색·한 칸, 그리고 대시보드의 '오늘 체크'.
export const colorKeys=['green','blue','violet','orange','pink','teal','red','slate'];
// 색 값은 공통 부품(design/parts.css)의 --series-* 토큰에서 읽는다. 저장되는 값은 그대로 hex.
export function trackerPalette(){
 const style=getComputedStyle(document.documentElement);
 return ['#9ce38b','#67bbff','#d1a6ff','#ffb37d','#ff9aca','#64dbca','#f28e8e','#a5b4c6'].map((fallback,i)=>{const v=style.getPropertyValue('--series-'+colorKeys[i]).trim();return /^#[0-9a-f]{6}$/i.test(v)?v:fallback});
}
export function pickColor(palette,key,index=0){const i=colorKeys.indexOf(key);return palette[i>-1?i:index%palette.length]}
// 같은 카테고리의 트래커는 같은 색을 밝기만 달리한다.
export function shade(color,index){
 const amount=[0,.27,-.18,.42,-.27,.13][index%6];
 const target=amount>=0?255:0;
 return '#'+[1,3,5].map(n=>{
  const v=parseInt(color.slice(n,n+2),16);
  return Math.round(v+(target-v)*Math.abs(amount)).toString(16).padStart(2,'0');
 }).join('');
}

const make=(tag,text,cls)=>{const e=document.createElement(tag);if(text!=null)e.textContent=text;if(cls)e.className=cls;return e};

// 마지막 기록일에서 오늘까지 며칠 지났는지. 둘 다 서울 날짜(YYYY-MM-DD)이고, 기록이 없으면 null.
export const daysSince=(last,day)=>last?Math.round((Date.parse(day)-Date.parse(last))/86400000):null;

// 트래커 한 칸. 단위가 있으면 이름 옆에 그날 합계와 − + (+ 한 번은 규모만큼, 예전 기록은 1).
// 단위가 없으면 '했음/안 함' 체크 하나. since를 주면 이름 칸 오른쪽 끝에 D+며칠을 보인다(대시보드 카드는 주지 않는다).
export function trackChip({name,color,unit,since},saved){
 const row=make('div',null,'track'),head=make('span',null,'track-name'),text=make('span',null,'track-text'),dot=make('span',null,'ui-dot');
 dot.style.setProperty('--dot',color);dot.setAttribute('aria-hidden','true');
 text.append(make('span',name));
 head.append(dot,text);
 const sign=(txt,label)=>{const b=make('button',txt,'ui-toggle');b.type='button';b.setAttribute('aria-label',label);return b};
 row.append(head);
 const ago=since==null?null:make('span','D+'+since,'track-since');
 if(ago)ago.title='마지막 기록 후 '+since+'일';
 if(!unit){
  if(ago)text.append(ago);
  const done=sign(saved.length?'✓':'',name+' 했음');
  done.classList.add('track-done');done.setAttribute('aria-pressed',String(saved.length>0));
  row.append(done);
  return {row,done};
 }
 const sum=saved.reduce((total,r)=>total+(r.amount??1),0);
 text.append(make('span',saved.length?sum.toLocaleString('ko-KR')+unit:'','track-total'));
 if(ago)text.append(ago);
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
export function todayChecks({client,trackerId,signal,notice}){
 const element=make('div',null,'tracker-today'),date=make('p'),list=make('div',null,'track-list');
 element.append(date,list);
 let writing=false;
 async function load(){
  const day=today();
  const [roots,categories,entries]=await Promise.all([
   client.from('trackers').select('id,color').is('parent_tracker_id',null).order('name').order('id').abortSignal(signal),
   client.from('tracker_categories').select('id,name,archived_at,unit,unit_price').eq('tracker_id',trackerId).order('name').order('id').abortSignal(signal),
   client.from('tracker_entries_v2').select('id,category_id,source_id,amount').eq('tracker_id',trackerId).eq('record_date',day).order('created_at').order('id').abortSignal(signal),
  ]).then(results=>results.map(check));
  if(signal?.aborted)return;
  const palette=trackerPalette(),index=roots.findIndex(r=>r.id===trackerId);
  const color=pickColor(palette,roots[index]?.color,Math.max(0,index));
  date.textContent='오늘 · '+new Intl.DateTimeFormat('ko-KR',{month:'long',day:'numeric',weekday:'short',timeZone:'UTC'}).format(new Date(day+'T00:00:00Z'));
  const rows=categories.map((c,i)=>({...c,color:shade(color,i)})).filter(c=>!c.archived_at).map(c=>{
   const saved=entries.filter(r=>r.category_id===c.id),manual=saved.filter(r=>!r.source_id);
   const {row,minus,plus,done}=trackChip({name:c.name,color:c.color,unit:c.unit},saved);
   const add=amount=>async()=>check(await client.from('tracker_entries').insert({tracker_id:trackerId,category_id:c.id,record_date:day,amount}).abortSignal(signal));
   const on=(button,sign,work)=>{button.dataset.key=c.id+sign;button.onclick=()=>void write(button,day,work)};
   if(done){
    // 자동으로 들어온 기록만 있으면 끌 수 없다. 끄면 그날 손으로 넣은 기록을 모두 지운다.
    done.disabled=saved.length>0&&!manual.length;
    on(done,'✓',saved.length?async()=>check(await client.from('tracker_entries').delete().eq('record_date',day).is('source_id',null).eq('category_id',c.id).abortSignal(signal)):add(1));
   }else{
    minus.disabled=!manual.length;
    on(minus,'−',async()=>check(await client.from('tracker_entries').delete().eq('record_date',day).is('source_id',null).eq('id',manual.at(-1).id).abortSignal(signal)));
    on(plus,'+',add(c.unit_price??1));
   }
   return row;
  });
  list.replaceChildren(...(rows.length?rows:[make('p','트래커 없음')]));
 }
 async function write(control,day,work){
  if(writing||signal?.aborted)return;
  writing=true;
  for(const b of list.querySelectorAll('button'))b.disabled=true;
  try{
   // 날짜가 바뀐 채 열려 있던 카드면 쓰지 않고 오늘 것을 다시 읽는다.
   if(day===today())await work();
  }catch{if(!signal?.aborted)notice.bad('저장하지 못했습니다. 다시 시도해 주세요.')}
  try{await load()}
  catch{if(!signal?.aborted)notice.bad('기록을 불러오지 못했습니다. 새로고침해 주세요.')}
  finally{writing=false}
  list.querySelector('[data-key="'+control.dataset.key+'"]')?.focus({preventScroll:true});
 }
 return {element,load};
}
