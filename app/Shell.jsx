import Link from 'next/link';

export function Shell({active,children}) {
  return <><a className="skip" href="#content">본문으로 건너뛰기</a><header><div className="bar wrap">
    <Link href="/" className="brand"><b aria-hidden="true">DN</b>데이터 작업 노트</Link>
    {active==='홈' && <form className="search" action="/data-notes/notes/" role="search"><input aria-label="글 검색" type="search" name="q" placeholder="글 제목이나 설명으로 검색"/><button>검색</button></form>}
    <nav aria-label="주 메뉴">{[['홈','/'],['전체 글','/notes/'],['로그인','/admin/']].map(([name,href]) =>
      <a key={href} href={'/data-notes'+href} aria-current={active===name?'page':undefined}>{name}</a>)}</nav>
  </div></header><main className="wrap" id="content" tabIndex="-1">{children}</main>
  <footer className="wrap">데이터 작업 노트 · <Link href="/notes/">전체 글</Link></footer></>;
}
export function Card({post}) {
  return <article className="post"><Link href={'/notes/'+post.slug+'/'}>{post.title}</Link>
    <p>{post.description}</p><small>{post.category} · <time dateTime={post.date}>{post.date}</time></small></article>;
}
