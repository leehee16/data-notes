'use client';
import {useEffect,useRef,useState} from 'react';
import {PostCard} from '../PostCard';
import {matchesWords,searchWords} from '../../admin/search';
const Icon=({d})=><svg className="ui-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d}/></svg>;
export default function Archive({posts,topics,initial}){
  const read=params=>({q:typeof params.q==='string'?params.q:'',topic:topics.includes(params.topic)?params.topic:'',sort:params.sort==='old'?'old':'new'});
  const [filters,setFilters]=useState(()=>read(initial));
  const sheet=useRef(null);
  useEffect(()=>{
    const restore=()=>setFilters(read(Object.fromEntries(new URLSearchParams(location.search))));
    window.addEventListener('popstate',restore);
    return ()=>window.removeEventListener('popstate',restore);
  },[topics]);
  function update(changes){
    const next={...filters,...changes}, url=new URL(location.href);
    for(const [key,value] of Object.entries(next)){
      if(value && !(key==='sort'&&value==='new'))url.searchParams.set(key,value);
      else url.searchParams.delete(key);
    }
    setFilters(next);history.replaceState(history.state,'',url);
  }
  const words=searchWords(filters.q);
  const results=posts.filter(p=>(!filters.topic||filters.topic===p.category)&&matchesWords([p.title,p.description],words));
  if(filters.sort==='old')results.reverse();
  return <div className="archive"><form className="surface" onSubmit={e=>e.preventDefault()} role="search"><div className="ui-controls">
    <input className="control ui-search" type="search" placeholder="글 검색" aria-label="글 검색" value={filters.q} onChange={e=>update({q:e.target.value})}/>
    <div className="ui-filter"><button className="ui-tool" type="button" aria-haspopup="dialog" aria-label={filters.topic?'필터 (1개 적용)':'필터'} onClick={()=>sheet.current.showModal()}>
      <Icon d="M4 6h16M7 12h10M10 18h4"/>필터{filters.topic&&<span className="ui-badge">1</span>}</button></div>
    <label className="ui-sort"><Icon d="M7 4v16m0 0-3-3m3 3 3-3M17 20V4m0 0-3 3m3-3 3 3"/>
      <select aria-label="정렬" value={filters.sort} onChange={e=>update({sort:e.target.value})}><option value="new">최신순</option><option value="old">오래된순</option></select></label>
    </div></form>
    <dialog className="ui-sheet" ref={sheet} aria-label="필터" onClick={e=>{if(e.target===e.currentTarget)e.currentTarget.close();}}><div className="ui-sheet-body">
      <section><h3>카테고리</h3><div className="ui-sheet-options" role="group" aria-label="카테고리">{['',...topics].map(t=><button key={t} type="button" className="ui-option" aria-pressed={filters.topic===t} onClick={()=>update({topic:t})}>{t||'전체'}</button>)}</div></section>
      <div className="ui-sheet-foot"><button className="ui-text" type="button" onClick={()=>update({q:'',topic:'',sort:'new'})}>초기화</button><button className="button button-primary" type="button" onClick={()=>sheet.current.close()}>닫기</button></div>
    </div></dialog>
    <div><p className="status" role="status">글 {results.length}개</p>{results.map(p=><PostCard key={p.slug} post={p}/>)}{!results.length&&<p>조건에 맞는 글이 없습니다.</p>}</div></div>;
}
