'use client';
import Link from 'next/link';
import {usePathname} from 'next/navigation';
import {useState} from 'react';

const kinds = [['all', '전체'], ['post', '글'], ['feature', '기능']];
const bare = path => path.replace(/\/$/, '');

// 왼쪽 목록의 거르기. 줄은 서버가 그리고, 고른 종류가 아닌 줄은 split.css가 숨긴다.
// 홈에서는 목록이 본문이라 '본문으로 건너뛰기'가 여기로 온다. 글을 열면 오른쪽 칸(Pane)이 본문이다.
export function SplitList({children}) {
  const [show, setShow] = useState('all');
  const home = bare(usePathname()) === '';
  return <div className="split-list" data-show={show} {...(home && {id:'content', role:'main', tabIndex:-1})}>
    <div className="split-filter" role="group" aria-label="목록 거르기">
      {kinds.map(([kind, name]) => <button key={kind} className="chip" type="button" aria-pressed={show === kind} onClick={() => setShow(kind)}>{name}</button>)}
    </div>
    {children}
  </div>;
}

// 오른쪽 칸에 여는 줄. 지금 열린 글이면 표시한다.
export function RowLink({href, children}) {
  return <Link className="row" href={href} aria-current={bare(usePathname()) === bare(href) ? 'page' : undefined}>{children}</Link>;
}
