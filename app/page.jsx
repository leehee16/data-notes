import {Shell} from './Shell';
import GroupTile from './GroupTile';
import {GlassPost} from './GlassCard';
import {homeTiles, pinnedTiles} from '../admin/home-tiles.js';
import {homeCards} from '../lib/home-cards.js';
import {getPosts, publicGroups, withSummaries} from '../lib/posts';
import {publicSettings} from '../lib/settings';

export const dynamic = 'force-dynamic';
export const metadata = {title: '홈', description: '호진이 공개한 글과 작업공간에서 만들어 쓰는 기능을 둘러보세요.'};

// 작업공간 홈 관리에서 고정한 줄(hojin-apps의 home 스키마). 못 읽으면 고정 없이 그린다.
async function readPins(table, column) {
  try {
    const settings = await publicSettings();
    const endpoint = new URL('/rest/v1/' + table, settings.url);
    endpoint.search = new URLSearchParams({select:column, order:'pinned_at.asc'});
    const response = await fetch(endpoint, {headers:{apikey:settings.publishable_key, 'Accept-Profile':'home'}, cache:'no-store'});
    return response.ok ? await response.json() : [];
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

// 순서: 맨 윗줄(에이전트 두 칸, 한 칸에 쌓인 소개 카드 세 장, 고정한 글) → 나머지 글과 글묶음 → 기능 카드. 사이마다 구분선.
// 고정한 글은 두 칸이라 한 줄에 하나씩 놓이고, 남는 한 칸은 빈 격자로 둔다.
// 에이전트 카드는 말풍선과 같은 손그림 흰 테두리의 빈 자리다. 안을 채우는 기능은 아직 없다.
// 기능 카드는 누르는 링크가 아니다. 고정한 기능이 앞에 온다.
const introStrips = ['포트폴리오', '소개', '기타'];

export default async function Home() {
  const [posts, groups, postPins, tilePins] = await Promise.all([getPosts(), publicGroups(), readPins('post_pins', 'slug'), readPins('tile_pins', 'tile_key')]);
  const chosen = homeCards(posts, postPins.map(row => row.slug), groups);
  const full = await withSummaries([...chosen.pinned, ...chosen.cards.flatMap(card => card.post ?? card.posts)]);
  const pinned = chosen.pinned.map(full), cards = chosen.cards.map(card => card.post ? {post:full(card.post)} : {...card, posts:card.posts.map(full)});
  const card = (post, wide) => <GlassPost key={post.slug} post={post} wide={wide}/>;
  const front = pinnedTiles(tilePins), tiles = [...front, ...homeTiles.filter(tile => !front.includes(tile))];
  return <Shell active="홈">
    <div className="tile-frame">
      <div className="tile-grid home-top">
        <section className="tile-wide tile-agent" aria-label="에이전트">
          <svg className="tile-agent-shape" viewBox="0 0 200 100" preserveAspectRatio="none" aria-hidden="true" focusable="false">
            <path d="M6.5,4.8 C48,2.6 112,5.4 192.6,3.2 C196.8,3.3 197.6,6.4 197.2,11.5 C196.4,38 198.2,64 196.6,92.4 C196.5,96.2 193.8,97.1 189.5,96.6 C130,95.4 70,97.8 9.8,96.1 C5.2,96.3 3.4,93.9 3.6,89.2 C4.4,62 2.6,34 3.4,9.6 C3.5,6.1 4.2,4.9 6.5,4.8 Z"/>
          </svg>
        </section>
        <div className="tile-strips">
          {introStrips.map(name => <span key={name} className="tile-strip">{name}</span>)}
        </div>
        {pinned.map(post => card(post, true))}
        {repeat(pinned.length, i => <span key={i} className="tile tile-empty" aria-hidden="true"/>)}
      </div>
      {cards.length > 0 && <>
        <hr className="home-divider"/>
        <section className="tile-grid" aria-label="글">{cards.map(({post, group, posts}) => post ? card(post) : <GroupTile key={group.id} group={group}
          posts={posts.map(({slug, title, category, summary, writer, at, cover, coverType}) => ({slug, title, category, summary, writer, at, cover, coverType}))}/>)}</section>
      </>}
      <hr className="home-divider"/>
      <section className="tile-grid" aria-label="기능">
        {tiles.map(tile => <div key={tile.key} className={`tile${tile.size ? ' tile-' + tile.size : ''}`}>
          <span aria-hidden="true"><Art kind={tile.key}/></span>
          <span className="tile-name">{tile.name}</span>
        </div>)}
      </section>
    </div>
  </Shell>;
}
