import Link from 'next/link';
import {Shell} from './Shell';
import {getPosts,topicsOf} from '../lib/posts';
export default async function Home({searchParams}) {
  const posts=await getPosts(), topics=topicsOf(posts), query=await searchParams;
  const topic=topics.includes(query.topic)?query.topic:'';
  const featured=posts.find(post=>!topic || post.category===topic);
  return <Shell active="홈"><h1 className="sr">데이터 작업 노트</h1>
    <nav className="chips" aria-label="주제 선택">{['',...topics].map(t=><Link key={t} href={t?'/?topic='+encodeURIComponent(t):'/'} aria-current={t===topic?'true':undefined}>{t||'전체'}</Link>)}</nav>
    {featured && <Link className="feature" href={'/notes/'+featured.slug+'/'}><div><small>{featured.category}</small><h2>{featured.title}</h2><p>{featured.description}</p><strong>글 읽기 ↗</strong></div><div className="art" aria-hidden="true">{Array.from({length:6},(_,i)=><i key={i}/>)}</div></Link>}
    <section><div className="section-title"><h2>주제별 보기</h2><Link href="/notes/">전체 글</Link></div>
    <div className="topics">{topics.filter(t=>!topic||t===topic).map(t=><Link className="topic" key={t} href={'/notes/?topic='+encodeURIComponent(t)}><b>{t}</b><small>글 {posts.filter(p=>p.category===t).length}개</small></Link>)}</div></section></Shell>;
}
