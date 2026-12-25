'use client';
// 코멘트 없이 공개한 글. 글은 서버가 그리고, 여기서는 글 속 요소의 팝업과 폭 맞춤만 붙인다.
import {useEffect,useRef} from 'react';
import {mountBlocks} from '../../../admin/features/editor/blocks-view.js';
import {popup} from '../../design/popup.js';

export default function ArticleBlocks({parts}) {
  const root=useRef(null);
  useEffect(()=>{ mountBlocks(root.current,popup); },[parts]);
  return <div ref={root}>{parts.map((html,n)=><div className="reader-para-text" key={n} dangerouslySetInnerHTML={{__html:html}}/>)}</div>;
}
