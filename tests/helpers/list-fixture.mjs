export const listPosts = [
  {id:'a', title:'SQL로 일상의 데이터를 정리하는 방법', category_id:'c1', categories:{name:'데이터 분석'}, topics:['SQL','데이터 분석','PostgreSQL','일상','자동화','기록'], writer:'pickle', writers:{name:'pickle',badge:'pickle'}, revision:3, created_at:'2026-12-30T09:00:00Z', updated_at:'2026-12-31T09:00:00Z', publications:null, draft_paragraphs:[]},
  {id:'b', title:'작업을 마친 뒤 남겨두면 좋은 짧은 기록', category_id:'c2', categories:{name:'작업일지'}, topics:['기록','자동화'], writer:'dot', writers:{name:'dot',badge:'dot'}, revision:2, created_at:'2026-12-29T09:00:00Z', updated_at:'2026-12-30T10:00:00Z', publications:null, draft_paragraphs:[]},
  {id:'c', title:'찾기 쉬운 글 목록 만들기', category_id:'c3', categories:{name:'프로그래밍'}, topics:['UX','React','필터'], writer:'pickle', writers:{name:'pickle',badge:'pickle'}, revision:1, created_at:'2026-12-28T09:00:00Z', updated_at:'2026-12-29T09:00:00Z', publications:null, draft_paragraphs:[]},
];
export function listFixture({manyTags = false, failBody = false} = {}) {
  const posts = structuredClone(listPosts);
  if (manyTags) posts[2].topics.push(...Array.from({length:100}, (_,i)=>'태그'+i));
  const reads = [{draft_id:'b',read_revision:1},{draft_id:'c',read_revision:1}];
  const calls=[];
  function query(table) {
    let columns='', limit=Infinity, after='', conditions=[], body=false;
    const q={
      select(value) { columns=value; return q; }, order(){return q;}, limit(n){limit=n;return q;},
      gt(key,value){after=value;return q;}, eq(key,value){conditions.push([key,value]);return q;},
      lte(){return q;}, is(){return q;}, range(){return q;}, abortSignal(){return q;},
      filter(){body=true;return q;},
      then(ok,bad) {
        calls.push({table,columns,body});
        let data=table==='drafts' ? posts : table==='draft_reads' ? reads : [];
        if (table==='comments' && columns==='draft_id') data=[{draft_id:'a'},{draft_id:'a'}];
        if(after) data=data.filter(row=>(row.id || row.draft_id)>after);
        for(const [key,value] of conditions) if(key!=='author_id') data=data.filter(row=>row[key]===value);
        if(body) data=[];
        return Promise.resolve({data:structuredClone(data.slice(0,limit)),error:body && failBody ? new Error('offline') : null,count:data.length}).then(ok,bad);
      },
    };return q;
  }
  const client={schema() { return {from:query,rpc:query}; }};
  const categories={list:[{id:'c1',name:'데이터 분석'},{id:'c2',name:'작업일지'},{id:'c3',name:'프로그래밍'}],read:async()=>true,open(){},openTags(){},
    categoryPick() {const control=document.createElement('select');return {control,value:null};},
    tagField(control){return {control,value:[]};},
  };
  return {client,categories,calls};
}
