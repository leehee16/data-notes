'use client';

import {useEffect, useState} from 'react';

// Only category and coarse length are available to the replay.
const samples = [
  ["일상/기상",1], ["일상/기상",1], ["일상/기상",2], ["일상/게임",3],
  ["일상/기록",2], ["일상/게임",1], ["일상/앱",2], ["일상/식사",2],
  ["일상/휴식",2], ["취미/키보드",2], ["일상/인터넷",2], ["일상/휴식",2],
  ["일상/인터넷",1], ["취미/키보드",3], ["일상/식사",1], ["취미/키보드",1],
  ["관계",3], ["취미/키보드",2], ["취미/키보드",2], ["운동",1],
  ["문화/음악",2], ["일상/수면",2], ["일상/기상",1], ["취미/키보드",3],
  ["여행",2], ["여행",2], ["여행",2], ["일상/식사",2],
  ["문화/영화",1], ["일상/요리",2], ["일상/기록",2], ["일상/기상",1],
  ["여행",2], ["취미/키보드",3], ["일상/기상",1], ["일상/쇼핑",2],
  ["일상/기상",1], ["취미/키보드",2], ["거주/재계약",2], ["취업/지원",2],
  ["운동",2], ["일상/구독",2], ["문화/영화",2], ["문화/영화",3],
  ["문화/영화",2], ["문화/영화",1], ["일상/쇼핑",1], ["문화/영화",1],
  ["일상/생활",2], ["운동",2], ["일상/옵시디언",1], ["일상/기상",2],
  ["취미/키보드",3], ["관계/친구",1], ["일상/택배",1], ["취미/키보드",3],
  ["취미/키보드",1], ["일상/식사",2], ["일상/기상",1], ["취미/키보드",3],
  ["일상/식사",1], ["문화/영화",2], ["일상/식사",2], ["일상/식사",2],
  ["일상/옵시디언",2], ["취미/키보드",3], ["일상/택배",2], ["취미/키보드",2],
  ["운동",3], ["취미/키보드",2], ["문화/영화",2], ["일상/수면",1],
  ["일상/기상",1], ["취미/키보드",3], ["문화/영화",3], ["문화/영화",1],
  ["일상/옵시디언",2], ["일상/글쓰기",3], ["문화/영화",2], ["문화/영화",1],
  ["일상/기상",1], ["취미/키보드",3], ["일상/생활",1], ["취미/키보드",1],
  ["취미/키보드",2], ["취미/키보드",2], ["문화/영화",2], ["일상/식사",2],
  ["일상/식사",1], ["관계/친구",1], ["일상/외출",1], ["일상/기상",3],
  ["취미/키보드",3], ["문화/영화",1], ["문화/영화",1], ["운동",1],
  ["일상/식사",2], ["일상/기상",1], ["취미/키보드",2], ["일상/기록",1],
];

function elapsed(seconds) {
  return [Math.floor(seconds / 60), seconds % 60].map(n => String(n).padStart(2, '0')).join(':');
}

export default function RecordReplay() {
  const [count, setCount] = useState(1);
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
    const timer = setInterval(() => setCount(value => Math.min(value + 1, samples.length)), 1000);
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
  const rows = samples.slice(Math.max(0, end - 5), end).reverse();
  return <section className="recent-records" aria-label="최근 기록 재생">
    <div className="replay-bar">
      <span>REPLAY</span>
      {reduced === false && <button type="button" onClick={toggle}>
        {finished ? '다시 재생' : paused ? '재개' : '일시정지'}
      </button>}
    </div>
    <div className="replay-window">
      <ol key={end} aria-live="off">
        {rows.map(([category, length], index) => <li key={end - index}>
          <time dateTime={`PT${end - index}S`}>{elapsed(end - index)}</time>
          <span className="replay-category">{category}</span>
          <span aria-hidden="true" className="replay-silhouette" data-size={length}/>
        </li>)}
      </ol>
    </div>
  </section>;
}
