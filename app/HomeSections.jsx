import Link from 'next/link';

export function RecentRecords({posts}) {
  return <section className="recent-records">
    <h2>최근 기록</h2>
    {posts.length ? <ol>
      {posts.map(post => <li key={post.slug}>
        <Link href={'/notes/' + post.slug + '/'}>
          <time dateTime={post.date}>{post.date.replaceAll('-', '.')}</time>
          <span>{post.title}</span>
        </Link>
      </li>)}
    </ol> : <p>아직 공개한 기록이 없습니다.</p>}
  </section>;
}

export function RecordSummary({posts}) {
  const today = new Intl.DateTimeFormat('sv-SE', {timeZone: 'Asia/Seoul'}).format(new Date());
  const start = new Date(today + 'T00:00:00Z');
  start.setUTCDate(start.getUTCDate() - 6);
  const first = start.toISOString().slice(0, 10);
  const week = posts.filter(({date}) => date >= first && date <= today);
  const days = new Set(week.map(post => post.date)).size;

  return <section className="record-summary">
    <h2>기록 요약</h2>
    <dl>
      <div><dt>공개 기록</dt><dd>{posts.length}</dd></div>
      <div><dt>새 기록</dt><dd>{week.length}</dd></div>
      <div><dt>기록한 날</dt><dd>{days}<small>일</small></dd></div>
    </dl>
    <p>새 기록과 기록한 날은 오늘 포함 최근 7일 기준</p>
  </section>;
}

export function PlaygroundCard({title, description, symbol, href, meta}) {
  const content = <>
    <div className={`card-symbol ${symbol}`} aria-hidden="true"/>
    <h3>{title}</h3>
    <p>{description}</p>
    <small>{href ? meta : '준비 중 · 로그인 필요'}</small>
  </>;
  return href
    ? <Link className="surface playground-card" href={href}>{content}<span aria-hidden="true">↗</span></Link>
    : <article className="surface playground-card">{content}</article>;
}
