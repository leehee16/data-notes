'use client';
// 코멘트 없이 공개한 글. 글은 서버가 그리고, 여기서는 글 속 요소의 팝업과 폭 맞춤, 글 옆 길만 붙인다.
// html: 저장소에 있는 글(통째로 하나). parts: 글 관리에서 공개한 글(문단마다 하나)
import {useEffect,useRef} from 'react';
import {mountBlocks} from '../../../../admin/shared/post/blocks-view.js';
import {mountRoad} from '../../../../admin/shared/post/post-road.js';
import {popup} from '../../../design/popup.js';

export default function ArticleBlocks({html,parts,road}) {
  const root=useRef(null), text=useRef(null);
  useEffect(()=>{
    mountBlocks(text.current,popup);
    const box=html===undefined?text.current:text.current.firstElementChild;
    const way=mountRoad(root.current,{popup,read:()=>({...road,text:text.current,places:[...box.children].map(node=>({node,notes:0}))})});
    return ()=>way.dispose();
  },[html,parts,road]);
  return <div ref={root}><div ref={text}>{html===undefined
    ? parts.map((part,n)=><div className="reader-para-text" key={n} dangerouslySetInnerHTML={{__html:part}}/>)
    : <div dangerouslySetInnerHTML={{__html:html}}/>}</div></div>;
}
