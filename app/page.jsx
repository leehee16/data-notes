import {Shell} from './Shell';
import RecordReplay from './RecordReplay';
import {RecordSummary, PlaygroundCard} from './HomeSections';
import {getPosts} from '../lib/posts';

export const dynamic = 'force-dynamic';
export const metadata = {title: '홈', description: '최근 공개 기록과 블로그, 쿼리 실험실, 클립보드를 둘러보세요.'};

export default async function Home() {
  const posts = await getPosts();
  return <Shell active="홈">
    <h1 className="sr">홈</h1>
    <div className="record-overview">
      <RecordSummary posts={posts}/>
      <RecordReplay/>
    </div>
    <section className="playground">
      <h2>둘러보기</h2>
      <div className="playground-grid">
        <PlaygroundCard title="블로그" description="데이터를 살펴보고 판단한 과정" href="/notes/"
          meta={posts[0]?.title} symbol="journal"/>
        <PlaygroundCard title="쿼리 실험실" description="SQL을 실행하고 결과를 비교하는 곳" symbol="terminal"/>
        <PlaygroundCard title="클립보드" description="기기 사이에 텍스트를 옮기는 곳" symbol="copy"/>
      </div>
    </section>
  </Shell>;
}
