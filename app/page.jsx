import Link from 'next/link';
import {TopicFilter, FeaturedBanner, TopicCards} from './HomeSections';
import {Shell} from './Shell';
import {getPosts,topicsOf} from '../lib/posts';
const introduction = {
  title: '숫자가 바뀐 이유를 기록합니다.',
  description: '데이터를 모으고, 틀린 값을 찾고, 그 결과로 내린 판단을 남깁니다.',
  action: '전체 글 보기'
};

export const metadata = {title: introduction.title, description: introduction.description};

export default async function Home({searchParams}) {
  const posts=await getPosts(), topics=topicsOf(posts), query=await searchParams;
  const topic=topics.includes(query.topic)?query.topic:'';
  const featured=topic && posts.find(post => post.category === topic);
  return <Shell active="홈">
    <TopicFilter topics={topics} selected={topic}/>
    {featured ? <>
      <h1 className="sr">{topic}</h1>
      <FeaturedBanner post={featured}/>
    </> : <section className="feature intro">
      <div>
        <h1>{introduction.title}</h1>
        <p>{introduction.description}</p>
        <Link href="/notes/"><strong>{introduction.action} <span aria-hidden="true">↗</span></strong></Link>
      </div>
    </section>}
    <TopicCards topics={topics.filter(t => !topic || t === topic)} posts={posts}/>
  </Shell>;
}
