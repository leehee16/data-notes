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

// 홈 카드는 누르는 링크가 아니다. 나중에 카드 안에 요소를 넣는다.
// 맨 윗줄: 에이전트 카드(한 칸), 한 칸에 쌓인 좌우로 긴 카드 세 장, 고정한 카드, 남는 칸은 빈 격자로 둔다.
// 에이전트 카드는 말풍선과 같은 손그림 흰 테두리의 빈 자리다. 안을 채우는 기능은 아직 없다.
const introStrips = ['포트폴리오', '소개', '기타'];
const span = tile => tile.size === 'wide' ? 2 : 1;

export default async function Home() {
  const pins = await readPins();
  const used = 1 + 1 + pins.reduce((sum, tile) => sum + span(tile), 0);
  const empty = (3 - used % 3) % 3;
  return <Shell active="홈">
    <div className="tile-frame">
      <div className="tile-grid home-top">
        <section className="tile-agent" aria-label="에이전트">
          <svg className="tile-agent-shape" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true" focusable="false">
            <path d="M6.2,4.9 C30,2.8 62,5.6 93.4,3.4 C96.6,3.4 97.4,6.6 97.1,11.4 C96.2,38 98.1,64 96.5,92.2 C96.4,96 94.2,97 90.6,96.5 C62,95.2 34,97.9 9.4,96.2 C5.1,96.3 3.4,93.8 3.6,89.1 C4.5,62 2.5,34 3.4,9.7 C3.5,6.2 4.1,5 6.2,4.9 Z"/>
          </svg>
        </section>
        <div className="tile-strips">
          {introStrips.map(name => <span key={name} className="tile-strip">{name}</span>)}
        </div>
        {pins.map(tile => <div key={tile.key} className={`tile tile-pinned${tile.size === 'wide' ? ' tile-wide' : ''}`}>
          <span aria-hidden="true"><Art kind={tile.key}/></span>
          <span className="tile-name">{tile.name}</span>
        </div>)}
        {repeat(empty, i => <span key={i} className="tile tile-empty" aria-hidden="true"/>)}
      </div>
      <hr className="home-divider"/>
      <div className="tile-grid">
        {homeTiles.map(tile => <div key={tile.key} className={`tile${tile.size ? ' tile-' + tile.size : ''}`}>
          <span aria-hidden="true"><Art kind={tile.key}/></span>
          <span className="tile-name">{tile.name}</span>
        </div>)}
      </div>
    </div>
  </Shell>;
}
