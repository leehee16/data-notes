'use client';

import {useEffect, useState} from 'react';
import {samples} from './replay-data';

export default function RecordReplay() {
  const [count, setCount] = useState(Math.min(5, samples.length));
  const [paused, setPaused] = useState(false);
  const [reduced, setReduced] = useState(null);
  const finished = count === samples.length;

  useEffect(() => {
    const preference = matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setReduced(preference.matches);
    update();
    preference.addEventListener('change', update);
    return () => preference.removeEventListener('change', update);
  }, []);

  useEffect(() => {
    if (paused || reduced !== false || finished) return;
    const timer = setInterval(() => setCount(value => Math.min(value + 1, samples.length)), 10_000);
    return () => clearInterval(timer);
  }, [paused, reduced, finished]);

  function toggle() {
    if (finished) {
      setCount(Math.min(5, samples.length));
      setPaused(false);
    } else {
      setPaused(value => !value);
    }
  }

  const end = reduced ? 5 : count;
  const rows = samples.slice(Math.max(0, end - 5), end).reverse();
  return <section className="recent-records" aria-label="기록 재생">
    <div className="replay-bar">
      <span>기록 재생</span>
      {reduced === false && <button type="button" onClick={toggle}>
        {finished ? '다시 재생' : paused ? '재개' : '일시정지'}
      </button>}
    </div>
    <div className="replay-window">
      <ol key={end} aria-live="off">
        {rows.map(([time, category, length], index) => <li key={end - index}>
          <span className="replay-time">
            {time ? <time dateTime={time}>{time}</time> : <span aria-label="시각 없음">—</span>}
          </span>
          <span className="replay-category" lang="en">{category}</span>
          <span aria-hidden="true" className="replay-silhouette" data-size={length}/>
        </li>)}
      </ol>
    </div>
  </section>;
}
