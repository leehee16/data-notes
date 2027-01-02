import Link from 'next/link';
import {homeTiles, pinnedTiles} from '../../admin/home-tiles.js';
import {homeCards} from '../../lib/home-cards.js';
import {getPosts, publicGroups, withSummaries} from '../../lib/posts';
import {publicSettings} from '../../lib/settings';
import {siteHeader} from '../../lib/site-header';
import {cardDay} from '../design/card-day.js';
import {groupWord} from '../design/glass-card.js';
import {shapeOf} from '../design/post-shape.js';
import WriterName from '../WriterName';
import FeatureArt from './FeatureArt';
import GroupRow from './GroupRow';
import {RowLink, SplitList} from './SplitList';
import './split.css';

export const dynamic = 'force-dynamic';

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

// 표지가 없는 글은 글마다 정해진 도형이 들어간다.
const Cover = ({post}) => <img className="row-cover" src={post.cover || shapeOf(post.slug)} alt=""/>;

function PostRow({post, pinned}) {
  return <li><RowLink href={'/notes/' + post.slug + '/'}>
    <span className="row-text">
      {(pinned || post.category) && <span className="row-tags">{pinned && <span>고정</span>}{post.category && <span>{post.category}</span>}</span>}
      <h2 className="row-title">{post.title}</h2>
      {post.summary && <span className="row-summary">{post.summary}</span>}
      <span className="row-by">{post.writer && <b><WriterName name={post.writer} badge={post.badge}/></b>}<span>{cardDay(post.at)}</span></span>
    </span>
    <Cover post={post}/>
  </RowLink></li>;
}

function PostGroup({group, posts}) {
  const latest = posts.reduce((found, post) => new Date(post.at) > new Date(found.at) ? post : found);
  return <li><GroupRow name={group.name} posts={posts.map(({slug, title, at}) => ({slug, title, at}))}>
    <span className="row-text">
      <span className="row-tags"><span>{groupWord}</span></span>
      <b className="row-title">{group.name}</b>
      <span className="row-by"><span>{posts.length}편</span></span>
    </span>
    <Cover post={latest}/>
  </GroupRow></li>;
}

// 공개 홈과 글의 틀. 왼쪽은 얼굴과 목록, 오른쪽은 콘텐츠 칸(Pane). 줄을 눌러도 왼쪽은 다시 그리지 않는다.
// 목록 순서: 고정한 글 → 나머지 글과 글묶음 → 기능(고정한 기능이 앞). 기능 줄은 누르는 링크가 아니다.
export default async function SplitLayout({children}) {
  const [posts, groups, postPins, tilePins] = await Promise.all([getPosts(), publicGroups(), readPins('post_pins', 'slug'), readPins('tile_pins', 'tile_key')]);
  const chosen = homeCards(posts, postPins.map(row => row.slug), groups);
  const full = await withSummaries([...chosen.pinned, ...chosen.cards.flatMap(card => card.post ?? [])]);
  const front = pinnedTiles(tilePins), features = [...front, ...homeTiles.filter(tile => !front.includes(tile))];
  return <div className="split">
    <div className="split-side">
      <div className="masthead-slot" dangerouslySetInnerHTML={{__html: siteHeader('홈')}}/>
      <SplitList>
        <ul className="rows rows-post" aria-label="글">
          {chosen.pinned.map(post => <PostRow key={post.slug} post={full(post)} pinned/>)}
          {chosen.cards.map(({post, group, posts}) => post ? <PostRow key={post.slug} post={full(post)}/> : <PostGroup key={group.id} group={group} posts={posts}/>)}
        </ul>
        <ul className="rows rows-feature" aria-label="기능">
          {features.map(({key, name}) => <li key={key} className="row row-feature"><span className="row-title">{name}</span><span className="row-art" aria-hidden="true"><span className="row-stage"><FeatureArt kind={key}/></span></span></li>)}
        </ul>
        <footer className="split-foot"><span>hojin</span><Link href="/notes/">전체 글 ↗</Link></footer>
      </SplitList>
    </div>
    {children}
  </div>;
}
