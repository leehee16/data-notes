import Link from 'next/link';
import {siteHeader} from '../lib/site-header';

export function Shell({active, children}) {
  return <>
    <div dangerouslySetInnerHTML={{__html: siteHeader(active)}}/>
    <main className="wrap" id="content" tabIndex="-1">{children}</main>
    <footer className="wrap"><span>데이터 작업 노트</span><Link href="/notes/">전체 글 ↗</Link></footer>
  </>;
}
