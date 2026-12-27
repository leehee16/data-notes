import Link from 'next/link';
import {Cover} from './Cover';

// 그림은 글자를 뺀 모양이라 읽기 프로그램에는 제목만 들린다. 자리 계산은 lib/card-picture.js.
function Picture({picture}) {
  switch (picture.kind) {
    case 'image':
      return <img className="post-tile-photo" src={picture.src} alt="" loading="lazy"/>;
    case 'line':
      return <svg className="post-tile-line" viewBox="0 0 100 100" preserveAspectRatio="none">
        {picture.lines.map(({d, dots, color, strong}, i) => <g key={i} style={{stroke:color}} data-strong={strong || undefined}>
          <path d={d}/>
          {dots.map((at, n) => <path key={n} className="post-tile-dot" d={`M${at}h.01`}/>)}
        </g>)}
      </svg>;
    case 'bars':
      return <div className="post-tile-bars">
        {picture.groups.map((group, i) => <div key={i}>
          {group.map(({from, size, color}, n) => <i key={n} style={{marginInlineStart:from + '%', width:size + '%', background:color}}/>)}
        </div>)}
      </div>;
    case 'schema':
      return <svg className="post-tile-schema" viewBox={`-2 -2 ${picture.width + 4} ${picture.height + 4}`} style={{maxWidth:picture.width * 1.5}}>
        {picture.paths.map((d, i) => <path key={i} d={d}/>)}
        {picture.nodes.map(({x, y, w, h, lines}, i) => <g key={i}>
          <rect x={x} y={y} width={w} height={h} rx="9"/>
          {lines.length > 0 && <text x={x + w / 2} y={y + h / 2 - (lines.length - 1) * 8}>{lines.map((line, n) => <tspan key={n} x={x + w / 2} dy={n ? 16 : 0}>{line}</tspan>)}</text>}
        </g>)}
      </svg>;
    default:
      return null;
  }
}

// 홈의 글 카드. 카드 전체가 그 글로 가는 링크다. 표지가 있으면 표지를 채우고, 없으면 글 속 그림을, 그것도 없으면 제목을 크게 쓴다.
export function PostTile({post, picture, wide}) {
  if (post.cover) return <Link href={'/notes/' + post.slug + '/'} className={'tile post-tile tile-cover' + (wide ? ' tile-wide' : '')}>
    <Cover src={post.cover}/>
    <h2 className="post-tile-title">{post.title}</h2>
  </Link>;
  return <Link href={'/notes/' + post.slug + '/'} className={'tile post-tile' + (wide ? ' tile-wide' : '')} data-plain={picture ? undefined : ''}>
    <h2 className="post-tile-title">{post.title}</h2>
    {picture && <div className="post-tile-picture" aria-hidden="true"><Picture picture={picture}/></div>}
  </Link>;
}
