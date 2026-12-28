import Link from 'next/link';
import WriterName from './WriterName';
import {cardDay} from './design/card-day.js';
import {shapeOf, shapeType} from './design/post-shape.js';

// 그림 자리. 표지가 없는 글은 글마다 정해진 도형이 들어간다. 모양은 design/glass.css.
export function GlassArt({post}) {
  const src = post.cover || shapeOf(post.slug), type = post.cover ? post.coverType : shapeType;
  return <span className="glass-art" aria-hidden="true">
    <img className="glass-ground" src={src} data-type={type} alt=""/>
    <img className="glass-picture" src={src} data-type={type} alt=""/>
  </span>;
}

// 홈의 글 카드: 그림 위 유리에 제목, 짧은 요약, 쓴 사람과 날짜, 왼쪽 위 유리에 카테고리. 카드 전체가 그 글로 가는 링크다.
export function GlassPost({post, wide}) {
  return <Link href={'/notes/' + post.slug + '/'} className={'glass-card' + (wide ? ' tile-wide' : '')}>
    <GlassArt post={post}/>
    {post.category && <span className="glass-tag">{post.category}</span>}
    <span className="glass-pane">
      <h2 className="glass-title">{post.title}</h2>
      {post.summary && <span className="glass-summary">{post.summary}</span>}
      <span className="glass-by">{post.writer && <b><WriterName name={post.writer} badge={post.badge}/></b>}<span>{cardDay(post.at)}</span></span>
    </span>
  </Link>;
}
