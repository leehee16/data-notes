import Link from 'next/link';

export function WorkspaceEntry() {
  return <section className="surface home-workspace" aria-labelledby="home-workspace-title">
    <h2 id="home-workspace-title">작업공간</h2>
    <p>대시보드, 클립보드, 글 관리</p>
    <a className="button button-primary" href="/data-notes/workspace/">작업공간 열기 <span aria-hidden="true">↗</span></a>
    <small>Google 로그인 필요</small>
  </section>;
}

export function RecordSummary({posts}) {
  const latest = posts[0];
  const today = new Intl.DateTimeFormat('sv-SE', {timeZone: 'Asia/Seoul'}).format(new Date());
  const start = new Date(today + 'T00:00:00Z');
  start.setUTCDate(start.getUTCDate() - 6);
  const first = start.toISOString().slice(0, 10);
  const week = posts.filter(({date}) => date >= first && date <= today);

  return <section className="record-summary" aria-label="공개 글 요약">
    <dl>
      <div><dt>전체 공개 글</dt><dd>{posts.length}</dd></div>
      <div><dt>공개 글 <span>최근 7일</span></dt><dd>{week.length}</dd></div>
    </dl>
    {latest && <p className="latest-note">
      <span>최근 공개 글</span>
      <Link href={'/notes/' + latest.slug + '/'}>{latest.title}</Link>
    </p>}
  </section>;
}

export function PlaygroundCard({title, symbol, href, meta}) {
  const content = <>
    <div className={`card-symbol ${symbol}`} aria-hidden="true"/>
    <h3>{title}</h3>
    <small>{href ? meta : '준비 중 · 로그인 필요'}</small>
  </>;
  return href
    ? <Link className="surface playground-card" href={href}>{content}<span aria-hidden="true">↗</span></Link>
    : <article className="surface playground-card">{content}</article>;
}
