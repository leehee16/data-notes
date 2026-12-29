// 트래커 화면의 날짜와 기록 계산. 화면 부품을 부르지 않아 시험에서 바로 읽는다.
// 날짜는 서울 날짜(YYYY-MM-DD) 글자이고 계산만 UTC로 한다.
const DAY=86400000;
const at=date=>Date.parse(date+'T00:00:00Z');
export const shift=(date,n)=>new Date(at(date)+DAY*n).toISOString().slice(0,10);
// 월요일부터 일요일까지 일곱 날
const weekday=date=>(new Date(at(date)).getUTCDay()+6)%7;
export const weekOf=today=>Array.from({length:7},(_,i)=>shift(today,i-weekday(today)));
export function shiftMonth(month,n){
 const [year,m]=month.split('-').map(Number);
 return new Date(Date.UTC(year,m-1+n,1)).toISOString().slice(0,7);
}
// 월요일부터 시작하는 달력: 앞 빈칸 수와 그 달의 날짜들
export function monthDays(month){
 const first=month+'-01',count=Math.round((at(shiftMonth(month,1)+'-01')-at(first))/DAY);
 return {blanks:weekday(first),days:Array.from({length:count},(_,i)=>shift(first,i))};
}
// 한 날의 칸 표시: 트래커가 넣은 줄이 하나라도 있으면 auto, 손으로만 넣었으면 hand, 없으면 빈 글
export const mark=rows=>!rows?.length?'':rows.some(r=>r.source_id)?'auto':'hand';
const clock=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Seoul',hour:'2-digit',minute:'2-digit',hour12:false});
export function clockText(row){
 if(!row?.occurred_at)return '';
 return (row.occurred_at_estimated?'약 ':'')+clock.format(new Date(row.occurred_at));
}
// 트래커 하나가 마지막으로 넣은 줄. 시각이 없으면 그날 0시로 친다.
export function lastFrom(rows,sourceId){
 let last=null,best='';
 for(const r of rows){
  if(r.source_id!==sourceId)continue;
  const key=r.record_date+'/'+(r.occurred_at?new Date(r.occurred_at).toISOString():'');
  if(key>best){best=key;last=r;}
 }
 return last;
}
