'use client';

import {useEffect, useState} from 'react';

const types = [
  '기상','기상','기상','게임','일상','게임','앱 사용','식사','일상','일상',
  '일상','일상','일상','일상','식사','일상','일상','일상','일상','운동',
  '일상','수면','기상','일상','일상','일상','일상','식사','일상','요리',
  '일상','기상','일상','일상','기상','일상','기상','일상','일상','일상',
  '운동','일상','일상','일상','일상','일상','일상','일상','일상','운동',
  '일상','기상','일상','일상','일상','일상','일상','식사','기상','일상',
  '식사','일상','식사','식사','일상','일상','일상','일상','운동','일상',
  '일상','수면','기상','일상','일상','일상','일상','글쓰기','일상','일상',
  '기상','일상','일상','일상','일상','일상','일상','식사','식사','일상',
  '일상','기상','일상','일상','일상','운동','식사','기상','일상','일상'
];

function elapsed(seconds) {
  return [Math.floor(seconds / 60), seconds % 60].map(n => String(n).padStart(2, '0')).join(':');
}

export default function RecordReplay() {
  const [count, setCount] = useState(1);
  const [paused, setPaused] = useState(false);
  const [reduced, setReduced] = useState(null);
  const finished = count === types.length;

  useEffect(() => {
    const preference = matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setReduced(preference.matches);
    update();
    preference.addEventListener('change', update);
    return () => preference.removeEventListener('change', update);
  }, []);

  useEffect(() => {
    if (paused || reduced !== false || finished) return;
    const timer = setInterval(() => setCount(value => Math.min(value + 1, types.length)), 1000);
    return () => clearInterval(timer);
  }, [paused, reduced, finished]);

  function toggle() {
    if (finished) {
      setCount(1);
      setPaused(false);
    } else {
      setPaused(value => !value);
    }
  }

  const end = reduced ? 5 : count;
  const rows = types.slice(Math.max(0, end - 5), end).reverse();
  return <section className="recent-records" aria-label="최근 기록 재생">
    <div className="replay-bar">
      <span>REPLAY</span>
      {reduced === false && <button type="button" onClick={toggle}>
        {finished ? '다시 재생' : paused ? '재개' : '일시정지'}
      </button>}
    </div>
    <div className="replay-window">
      <ol key={end} aria-live="off">
        {rows.map((type, index) => <li key={end - index}>
          <time dateTime={`PT${end - index}S`}>{elapsed(end - index)}</time>
          {type} 기록
        </li>)}
      </ol>
    </div>
  </section>;
}
