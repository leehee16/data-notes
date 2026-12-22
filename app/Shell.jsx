import Link from 'next/link';
import {siteHeader} from '../lib/site-header';

export function Shell({active, children}) {
  return <>
    <div className="masthead-slot" dangerouslySetInnerHTML={{__html: siteHeader(active)}}/>
    <main className="wrap" id="content" tabIndex="-1">{children}</main>
    <footer className="wrap"><span>hojin</span><Link href="/notes/">전체 글 ↗</Link></footer>
  </>;
}
