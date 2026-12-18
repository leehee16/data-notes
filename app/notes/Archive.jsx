'use client';
import {useEffect,useId,useState} from 'react';
import {PostCard} from '../PostCard';
import styles from './Archive.module.css';
const normalize=s=>s.normalize('NFKC').toLocaleLowerCase('ko');
export default function Archive({posts,topics,initial}){
  const read=params=>({q:typeof params.q==='string'?params.q:'',topic:topics.includes(params.topic)?params.topic:'',sort:params.sort==='old'?'old':'new'});
  const [filters,setFilters]=useState(()=>read(initial));
  const [moreOpen,setMoreOpen]=useState(()=>Boolean(filters.topic || filters.sort==='old'));
  const moreId=useId();
  const moreActive=Boolean(filters.topic || filters.sort==='old');
  useEffect(()=>{
    const restore=()=>{
      const next=read(Object.fromEntries(new URLSearchParams(location.search)));
      setFilters(next);
      setMoreOpen(Boolean(next.topic || next.sort==='old'));
    };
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
  const words=normalize(filters.q.trim()).split(/\s+/);
  const results=posts.filter(p=>(!filters.topic||filters.topic===p.category)&&words.every(w=>normalize(p.title+' '+p.description).includes(w)));
  if(filters.sort==='old')results.reverse();
  return <div className="archive"><form className="surface" onSubmit={e=>e.preventDefault()} role="search">
    <label className="field">글 검색<input className="control" type="search" value={filters.q} onChange={e=>update({q:e.target.value})}/></label>
    <button className={'button '+styles.toggle} type="button"
      aria-expanded={moreOpen} aria-controls={moreId}
      onClick={()=>setMoreOpen(open=>!open)}>
      <span>주제·정렬{moreActive ? ' · 적용 중' : ''}</span>
      <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24"
        fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d={moreOpen ? 'm6 15 6-6 6 6' : 'm6 9 6 6 6-6'}/>
      </svg>
    </button>
    <div id={moreId} className={styles.more} data-open={moreOpen}>
      <label className="field">주제<select className="control" value={filters.topic} onChange={e=>update({topic:e.target.value})}><option value="">모든 주제</option>{topics.map(t=><option key={t}>{t}</option>)}</select></label>
      <label className="field">정렬<select className="control" value={filters.sort} onChange={e=>update({sort:e.target.value})}><option value="new">최신순</option><option value="old">오래된순</option></select></label>
    </div>
    <button className={'button '+styles.reset} type="button"
      onClick={()=>{update({q:'',topic:'',sort:'new'});setMoreOpen(false);}}>초기화</button></form>
    <div><p className="status" role="status">글 {results.length}개</p>{results.map(p=><PostCard key={p.slug} post={p}/>)}{!results.length&&<p>조건에 맞는 글이 없습니다.</p>}</div></div>;
}
