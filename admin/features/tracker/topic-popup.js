// 주제 하나를 다 보는 창: 한 달 달력, 고른 날의 기록, 붙인 트래커.
import {button,el,empty,pager} from '../../design/ui.js';
import {popup} from '../../design/popup.js';
import {clockText,lastFrom,mark,monthDays,shiftMonth} from './topic-model.js';
import {kindLabel} from './topic-sources.js';
import {startLabel} from './topic-names.js';

const fmt=(date,options)=>new Intl.DateTimeFormat('ko-KR',{...options,timeZone:'UTC'}).format(new Date(date+'T00:00:00Z'));
const num=n=>n.toLocaleString('ko-KR');

// read(id): {topic, rows, sources} 또는 없으면 null. topic: {id,name,unit,size,closed,legacy}
// on: add(topic,date) · remove(topic,row) · toggle(source,on) · attach(topic,sources) · edit(topic)
// editable가 false면(read 권한) 더하기·지우기·고치기·트래커 스위치를 감춘다.
export function topicPopup({today,read,on,onClose,editable=true}){
 let id=null,month=today.slice(0,7),selected=today,view=null;
 const box=popup({wide:true,className:'topic-popup',onClose(){id=null;onClose?.()}});
 const move=n=>{month=n===null?today.slice(0,7):shiftMonth(month,n);if(n===null)selected=today;draw()};
 const pages=pager({prevLabel:'이전 달',nextLabel:'다음 달',todayLabel:'오늘',onPrev:()=>move(-1),onToday:()=>move(null),onNext:()=>move(1)});
 const monthName=el('strong'),count=el('span',null,'topic-count'),edit=button('고치기',{small:true,onClick:()=>view&&on.edit(view.topic)});
 const bar=el('div',null,'topic-bar');bar.append(pages.element,monthName,count,edit);
 const calendar=el('div',null,'topic-cal');calendar.setAttribute('role','group');calendar.setAttribute('aria-label','달력');
 const day=el('section',null,'topic-day'),sources=el('section',null,'topic-sources');
 box.body.append(bar,calendar,day,sources);

 function total(topic,rows){
  if(!topic.unit)return num(rows.length)+'건';
  return num(rows.reduce((sum,r)=>sum+(r.amount??1),0))+topic.unit;
 }
 function draw(){
  if(id===null)return;
  view=read(id);
  if(!view){box.close();return}
  const {topic,rows}=view,byDay=new Map();
  for(const r of rows)(byDay.get(r.record_date)??(byDay.set(r.record_date,[]),byDay.get(r.record_date))).push(r);
  const focused=box.element.contains(document.activeElement)?document.activeElement.dataset.key:null;
  box.heading.textContent=topic.name+(topic.closed&&!topic.legacy?' · 보관됨':'');
  edit.hidden=Boolean(topic.legacy)||!editable;
  monthName.textContent=fmt(month+'-01',{year:'numeric',month:'long'});
  count.textContent=total(topic,rows.filter(r=>r.record_date.startsWith(month)));
  pages.next.disabled=month>=today.slice(0,7);
  const {blanks,days}=monthDays(month);
  calendar.replaceChildren(...[...'월화수목금토일'].map(w=>el('span',w,'topic-weekday')),...Array.from({length:blanks},()=>el('span')),
   ...days.map(date=>{
    const node=el('button',String(Number(date.slice(-2))),'topic-date'),got=byDay.get(date)??[];
    node.type='button';node.disabled=date>today;node.dataset.mark=mark(got);node.dataset.key='date:'+date;
    node.setAttribute('aria-pressed',String(date===selected));node.setAttribute('aria-label',fmt(date,{month:'long',day:'numeric'})+' 기록 '+got.length+'건');
    node.onclick=()=>{selected=date;draw()};
    return node;
   }));
  drawDay(topic,byDay.get(selected)??[]);
  drawSources(topic,rows);
  if(focused)box.body.querySelector('[data-key="'+focused+'"]')?.focus({preventScroll:true});
 }
 function drawDay(topic,rows){
  const list=el('ul',null,'tracker-rows');
  const sorted=[...rows].sort((a,b)=>(a.occurred_at??'').localeCompare(b.occurred_at??''));
  list.append(...sorted.map(r=>{
   const row=el('li'),time=el('time',clockText(r),'topic-time'),words=el('span',null,'tracker-row-name'),source=view.sources.find(s=>s.source_id===r.source_id);
   words.append(el('span',topic.unit?num(r.amount??1)+topic.unit:topic.name));
   if(source)words.append(el('small',source.event_name,'ui-label'));
   const by=el('span',r.source_id?'자동':'직접','ui-tag');if(r.source_id)by.classList.add('topic-auto');
   row.append(time,words,by);
   if(editable){
    const remove=button('지우기',{small:true,onClick:()=>on.remove(topic,r)});
    remove.setAttribute('aria-label',fmt(r.record_date,{month:'long',day:'numeric'})+' '+(clockText(r)||topic.name)+' 기록 지우기');
    row.append(remove);
   }
   return row;
  }));
  const parts=[el('h3',fmt(selected,{month:'long',day:'numeric',weekday:'short'}))];
  parts.push(rows.length?list:empty('기록이 없어요.'));
  if(!topic.closed&&editable){
   const add=button(topic.unit?'+ '+num(topic.size)+topic.unit:'+ 기록',{small:true,onClick:()=>on.add(topic,selected)});
   add.dataset.key='add';
   const line=el('div',null,'topic-line');line.append(add);parts.push(line);
  }
  day.replaceChildren(...parts);
 }
 function drawSources(topic,rows){
  sources.hidden=Boolean(topic.legacy);
  if(topic.legacy){sources.replaceChildren();return}
  const list=el('ul',null,'tracker-rows');
  const shown=view.sources.filter(s=>s.state!=='closed');
  list.append(...shown.map(source=>{
   const row=el('li'),words=el('span',null,'tracker-row-name'),label=(kindLabel[source.event_kind]??source.event_kind)+' · '+source.event_name,isOn=source.state==='on';
   const last=lastFrom(rows,source.source_id);
   const since=last?'마지막 '+fmt(last.record_date,{month:'numeric',day:'numeric'})+(clockText(last)?' '+clockText(last):''):startLabel(source.starts_on);
   words.append(el('span',label),el('small',since,'ui-label'));
   row.append(words);
   if(editable){
    const node=el('button',null,'buy-switch');
    node.type='button';node.dataset.key='source:'+source.source_id;
    node.setAttribute('role','switch');node.setAttribute('aria-checked',String(isOn));node.setAttribute('aria-label',topic.name+' '+label);
    node.onclick=()=>on.toggle(source,!isOn,node);
    row.append(node);
   }else row.append(el('span',isOn?'켜짐':'꺼짐','ui-tag'));
   return row;
  }));
  const parts=[el('h3','트래커')];
  if(shown.length)parts.push(list);
  if(!topic.closed&&editable){
   const more=button('+ 트래커',{small:true,onClick:()=>on.attach(topic,view.sources)});
   more.dataset.key='attach';
   const line=el('div',null,'topic-line');line.append(more);parts.push(line);
  }
  sources.replaceChildren(...parts);
 }
 return {
  draw,
  open(next,date=today){
   id=next;selected=date;month=date.slice(0,7);
   if(!box.element.open)document.body.append(box.element);
   draw();box.open();
  },
  ask:(question,yes)=>box.ask(question,yes),
  get isOpen(){return box.isOpen},
  close(){box.close();box.element.remove()},
 };
}
