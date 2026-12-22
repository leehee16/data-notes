import Link from 'next/link';
import {Shell} from './Shell';
import {homeTiles, pinnedTiles} from '../admin/home-tiles.js';
import {publicSettings} from '../lib/settings';

export const dynamic = 'force-dynamic';
export const metadata = {title: '홈', description: '호진의 작업공간에서 만들어 쓰는 기능을 둘러보세요.'};

// 작업공간 홈 관리에서 고정한 카드. 못 읽으면 고정 영역 없이 격자만 그린다.
async function readPins() {
  try {
    const settings = await publicSettings();
    const endpoint = new URL('/rest/v1/home_pins', settings.url);
    endpoint.search = new URLSearchParams({select:'tile_key', order:'pinned_at.asc'});
    const response = await fetch(endpoint, {headers:{apikey:settings.publishable_key}, cache:'no-store'});
    return response.ok ? pinnedTiles(await response.json()) : [];
  } catch {
    return [];
  }
}

const repeat = (count, render) => Array.from({length: count}, (_, i) => render(i));

function Art({kind}) {
  switch (kind) {
    case 'clipboard':
      return <div className="tile-art">
        {repeat(3, i => <span key={'b' + i} className="clip-bin" style={{top: `${22 + i * 19}%`}}/>)}
        {repeat(3, i => <span key={'c' + i} className={`clip-chip c${i + 1}`}/>)}
      </div>;
    case 'timeline':
      return <div className="tile-art timeline-art"><div className="timeline-rail">
        {repeat(24, i => <span key={i} className="tile-line" style={{width: `${45 + (i * 37) % 40}%`}}/>)}
      </div></div>;
    case 'parcel-items':
      // 택배가 추적선을 끝까지 간 뒤 오른쪽 선반에 물건으로 꽂힌다(물건 그림을 시계 방향으로 돌린 모양).
      return <div className="tile-art">
        <span className="parcel-track"/>
        <span className="parcel-dots">{repeat(4, i => <i key={i}/>)}</span>
        <span className="items-shelf"/>
        {[3.2, 4.4, 2.6].map((length, i) => <span key={i} className={`items-box b${i + 1}`} style={{'--len': `${length}rem`}}/>)}
        <span className="parcel-ride"><span className="parcel-box"/></span>
      </div>;
    case 'collection':
      return <div className="tile-art monitor-art">
        {repeat(9, i => <span key={i} style={{transitionDelay: `${i * 70}ms`}}/>)}
      </div>;
    case 'notes':
      return <div className="tile-art notes-art">
        {[92, 78, 86, 54].map((width, i) => <span key={i} className="tile-line" style={{'--grow': `${width}%`}}/>)}
      </div>;
    case 'garden':
      return <div className="tile-art garden-art">
        {repeat(28, i => <span key={i} style={{transitionDelay: `${(i * 53) % 600}ms`}}/>)}
      </div>;
    default:
      return null;
  }
}

// 맨 윗줄: 한 칸에 쌓인 좌우로 긴 카드 세 장 다음에 고정한 카드, 남는 칸은 빈 격자로 둔다.
const introStrips = ['포트폴리오', '소개', '기타'];
const span = tile => tile.size === 'wide' ? 2 : 1;

export default async function Home() {
  const pins = await readPins();
  const used = 1 + pins.reduce((sum, tile) => sum + span(tile), 0);
  const empty = (3 - used % 3) % 3;
  return <Shell active="홈">
    <h1 className="home-title">호진의 작업공간</h1>
    <div className="tile-frame">
      <div className="tile-grid home-top">
        <div className="tile-strips">
          {introStrips.map(name => <span key={name} className="tile-strip">{name}</span>)}
        </div>
        {pins.map(tile => <Link key={tile.key} className={`tile tile-pinned${tile.size === 'wide' ? ' tile-wide' : ''}`} href={tile.href}>
          <span className="tile-pin">고정</span>
          <span aria-hidden="true"><Art kind={tile.key}/></span>
          <span className="tile-name">{tile.name}</span>
        </Link>)}
        {repeat(empty, i => <span key={i} className="tile tile-empty" aria-hidden="true"/>)}
      </div>
      <div className="tile-grid">
        {homeTiles.map(tile => <Link key={tile.key} className={`tile${tile.size ? ' tile-' + tile.size : ''}`} href={tile.href}>
          <span aria-hidden="true"><Art kind={tile.key}/></span>
          <span className="tile-name">{tile.name}</span>
        </Link>)}
      </div>
    </div>
  </Shell>;
}
