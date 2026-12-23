'use client';
import {useEffect,useState} from 'react';
import {PostCard} from '../PostCard';
import {matchesWords,searchWords} from '../../admin/search';
export default function Archive({posts,topics,initial}){
  const read=params=>({q:typeof params.q==='string'?params.q:'',topic:topics.includes(params.topic)?params.topic:'',sort:params.sort==='old'?'old':'new'});
  const [filters,setFilters]=useState(()=>read(initial));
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
  return <div className="archive"><form className="surface ui-controls" onSubmit={e=>e.preventDefault()} role="search">
    <input className="control ui-search" type="search" placeholder="글 검색" aria-label="글 검색" value={filters.q} onChange={e=>update({q:e.target.value})}/>
    <select className="control ui-select" aria-label="주제" value={filters.topic} onChange={e=>update({topic:e.target.value})}><option value="">모든 주제</option>{topics.map(t=><option key={t}>{t}</option>)}</select>
    <select className="control ui-select" aria-label="정렬" value={filters.sort} onChange={e=>update({sort:e.target.value})}><option value="new">최신순</option><option value="old">오래된순</option></select>
    <button className="button" type="button" onClick={()=>update({q:'',topic:'',sort:'new'})}>초기화</button></form>
    <div><p className="status" role="status">글 {results.length}개</p>{results.map(p=><PostCard key={p.slug} post={p}/>)}{!results.length&&<p>조건에 맞는 글이 없습니다.</p>}</div></div>;
}
