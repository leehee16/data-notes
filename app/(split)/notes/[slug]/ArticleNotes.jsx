'use client';
// 코멘트까지 공개한 글: 왼쪽 글, 오른쪽 같은 높이의 코멘트, 글 왼쪽에 길(post-road.js). 좁은 화면은 문단 옆 숫자를 눌러 연다. 방문자는 읽기만 한다.
// 모양은 app/design/reader.css, 자리 찾는 셈은 작업공간의 글 읽기와 같은 것을 쓴다.
import {useEffect,useRef,useState} from 'react';
import {findQuote,stackCards,stamp} from '../../../../admin/shared/post/comment-logic.js';
import {wrapText} from '../../../../admin/shared/post/mark-text.js';
import {mountBlocks} from '../../../../admin/shared/post/blocks-view.js';
import {mountRoad} from '../../../../admin/shared/post/post-road.js';
import WriterName from '../../../WriterName';
import {popup} from '../../../design/popup.js';
import {handBox,handCard} from '../../../design/hand-card.js';

function By({note}) {
  return <p className="note-by">{note.writer && <span><WriterName name={note.writer} badge={note.badge}/></span>}<time dateTime={note.created_at} suppressHydrationWarning>{stamp(note.created_at)}</time></p>;
}
function Replies({note}) {
  return note.replies.map(reply=><div className="note-reply" key={reply.id}><By note={reply}/><p className="note-text">{reply.content}</p></div>);
}
function Note({note,quote=false}) {
  return <article className="note-card" data-comment={note.id}>
    <svg className="hand-shape note-shape" viewBox={handBox} preserveAspectRatio="none" aria-hidden="true" focusable="false"><path d={handCard(note.id)}/></svg>
    <By note={note}/>
    {quote && note.quote && <q className="note-quote">{note.quote}</q>}
    <p className="note-text">{note.content}</p>
    <Replies note={note}/>
  </article>;
}

export default function ArticleNotes({paragraphs,road}) {
  const root=useRef(null), side=useRef(null), sheet=useRef(null);
  const [opened,setOpened]=useState(null);
  const cards=paragraphs.flatMap((p,i)=>p.question===null?p.notes.map(note=>({note,i})):[]);

  useEffect(()=>{
    mountBlocks(root.current,popup);
    const rows=[...root.current.querySelectorAll('.reader-para')];
    for(const {note,i} of cards){
      const text=rows[i].querySelector('.reader-para-text');
      if(!note.quote || text.querySelector(`mark[data-comment="${note.id}"]`))continue;
      const at=findQuote(text.textContent,note);
      if(at>=0)wrapText(text,at,at+note.quote.length,()=>{
        const mark=document.createElement('mark');
        mark.className='reader-mark';
        mark.dataset.comment=note.id;
        return mark;
      });
    }
    const column=side.current;
    column.dataset.ready='';
    function layout(){
      if(getComputedStyle(column).display==='none')return;
      const base=column.getBoundingClientRect().top;
      const items=cards.map(({note,i},index)=>{
        const target=rows[i].querySelector(`mark[data-comment="${note.id}"]`)??rows[i];
        const node=column.children[index];
        return {node,top:Math.max(0,target.getBoundingClientRect().top-base),height:node.offsetHeight};
      }).sort((a,b)=>a.top-b.top);
      const tops=stackCards(items);
      items.forEach(({node},n)=>{node.style.top=tops[n]+'px';});
      column.style.minHeight=items.length?tops.at(-1)+items.at(-1).height+'px':'';
    }
    layout();
    const observer=new ResizeObserver(layout);
    observer.observe(root.current);
    document.fonts?.ready.then(layout);
    const way=mountRoad(root.current,{popup,read:()=>({...road,text:rows[0].parentNode,
      places:rows.map((node,i)=>({node,notes:paragraphs[i].question===null?paragraphs[i].count:0}))})});
    return ()=>{ observer.disconnect(); way.dispose(); };
  },[paragraphs,road]);

  // 코멘트와 글 속 밑줄은 같이 밝아진다.
  function light(id){
    for(const node of root.current.querySelectorAll('[data-lit]'))node.removeAttribute('data-lit');
    if(!id)return;
    const nodes=root.current.querySelectorAll(`[data-comment="${id}"]`);
    for(const node of nodes)node.setAttribute('data-lit','');
    const card=cards.find(({note})=>note.id===id);
    if(card && ![...nodes].some(node=>node.matches('mark')))root.current.querySelectorAll('.reader-para')[card.i].setAttribute('data-lit','');
  }
  function open(i){ setOpened(i); sheet.current.showModal(); }
  function press(event){
    const mark=event.target.closest('mark[data-comment]');
    if(!mark || event.target.closest('a') || !getSelection().isCollapsed)return;
    if(getComputedStyle(side.current).display==='none')open(cards.find(({note})=>note.id===mark.dataset.comment).i);
    else light(mark.dataset.comment);
  }

  return <div className="reader-card reader-public" ref={root} onClick={press} onPointerLeave={()=>light(null)}
    onPointerOver={e=>{if(e.pointerType==='mouse')light(e.target.closest('[data-comment]')?.dataset.comment);}}>
    <div className="reader-body">
      <div className="reader-text">{paragraphs.map((p,i)=><div className="reader-para" key={i}>
        {p.question===null
          ? <><div className="reader-para-text" dangerouslySetInnerHTML={{__html:p.html}}/>
            {p.notes.length>0 && <button className="reader-add" type="button" aria-label={`코멘트 ${p.count}개`} onClick={()=>open(i)}><span className="reader-count">{p.count}</span></button>}</>
          : <div className="ask"><p className="ask-question">{p.question}</p>
            {p.notes.map(note=><div className="ask-answer" key={note.id} data-comment={note.id}>
              <By note={note}/><p className="ask-text">{note.content}</p><Replies note={note}/></div>)}</div>}
      </div>)}</div>
      <aside className="reader-side" ref={side} aria-label="코멘트">{cards.map(({note})=><Note key={note.id} note={note}/>)}</aside>
    </div>
    <dialog className="ui-sheet" ref={sheet} aria-label="코멘트" onClick={e=>{if(e.target===e.currentTarget)e.currentTarget.close();}}><div className="ui-sheet-body">
      <h2 className="reader-sheet-title">코멘트 {opened===null?'':paragraphs[opened].count}</h2>
      {opened!==null && paragraphs[opened].notes.map(note=><Note key={note.id} note={note} quote/>)}
      <div className="ui-sheet-foot"><span/><button className="button button-primary" type="button" onClick={()=>sheet.current.close()}>닫기</button></div>
    </div></dialog>
  </div>;
}
