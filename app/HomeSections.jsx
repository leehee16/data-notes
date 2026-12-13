import Link from 'next/link';

export function RecordSummary({posts}) {
  const today = new Intl.DateTimeFormat('sv-SE', {timeZone: 'Asia/Seoul'}).format(new Date());
  const start = new Date(today + 'T00:00:00Z');
  start.setUTCDate(start.getUTCDate() - 6);
  const first = start.toISOString().slice(0, 10);
  const week = posts.filter(({date}) => date >= first && date <= today);
  const days = new Set(week.map(post => post.date)).size;

  return <section className="record-summary" aria-label="기록 요약">
    <dl>
      <div><dt>RECORD COUNT</dt><dd>{posts.length}</dd></div>
      <div><dt>NEW RECORDS <span>7D</span></dt><dd>{week.length}</dd></div>
      <div><dt>ACTIVE DAYS <span>7D</span></dt><dd>{days}</dd></div>
    </dl>
    <p>공개 글 기준 · 7D는 오늘 포함 최근 7일</p>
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
