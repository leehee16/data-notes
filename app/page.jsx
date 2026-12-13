import {TopicFilter, FeaturedBanner, TopicCards} from './HomeSections';
import {Shell} from './Shell';
import {getPosts,topicsOf} from '../lib/posts';
export default async function Home({searchParams}) {
  const posts=await getPosts(), topics=topicsOf(posts), query=await searchParams;
  const topic=topics.includes(query.topic)?query.topic:'';
  const featured=posts.find(post=>!topic || post.category===topic);
  return <Shell active="홈"><h1 className="sr">데이터 작업 노트</h1>
    <TopicFilter topics={topics} selected={topic}/>
    {featured && <FeaturedBanner post={featured}/>}
    <TopicCards topics={topics.filter(t => !topic || t === topic)} posts={posts}/>
  </Shell>;
}
