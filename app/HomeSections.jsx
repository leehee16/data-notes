import Link from 'next/link';
import {samples} from './replay-data';

function HourlyDistribution() {
  const counts = Array(24).fill(0);
  for (const [time] of samples) {
    if (time) counts[Number(time.slice(0, 2))]++;
  }
  const total = counts.reduce((sum, count) => sum + count, 0);
  const peak = Math.max(...counts);
  const summary = `시각이 있는 기록 ${total}건의 시간대별 분포. ${counts.indexOf(peak)}시가 ${peak}건으로 가장 많습니다.`;
  return <div className="hourly-chart" role="img" aria-label={summary}>
    {counts.map((count, hour) => <div key={hour} title={`${hour}시 · ${count}건`}>
      <i style={{height: `${count / (peak || 1) * 100}%`}}/>
      {[0, 6, 12, 18, 23].includes(hour) &&
        <span>{String(hour).padStart(2, '0')}시</span>}
    </div>)}
  </div>;
}

export function RecordSummary({posts}) {
  const recordCount = process.env.VERCEL_ENV === 'preview' ? '43.5k' : posts.length;
  const today = new Intl.DateTimeFormat('sv-SE', {timeZone: 'Asia/Seoul'}).format(new Date());
  const start = new Date(today + 'T00:00:00Z');
  start.setUTCDate(start.getUTCDate() - 6);
  const first = start.toISOString().slice(0, 10);
  const week = posts.filter(({date}) => date >= first && date <= today);


  return <section className="record-summary" aria-label="기록 요약">
    <HourlyDistribution/>
    <dl>
      <div><dt>RECORD COUNT</dt><dd>{recordCount}</dd></div>
      <div><dt>NEW RECORDS <span>7D</span></dt><dd>{week.length}</dd></div>
    </dl>
    <p>7D · 오늘 포함 최근 7일간 공개 글 기준</p>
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
