import {Shell} from './Shell';
import {RecordSummary, PlaygroundCard, WorkspaceEntry} from './HomeSections';
import {getPosts} from '../lib/posts';

export const dynamic = 'force-dynamic';
export const metadata = {title: '홈', description: '공개 글을 읽고, 로그인하면 개인 작업공간을 열 수 있습니다.'};

export default async function Home() {
  const posts = await getPosts();
  return <Shell active="홈">
    <h1 className="sr">홈</h1>
    <div className="record-overview">
      <WorkspaceEntry/>
      <RecordSummary posts={posts}/>
    </div>
    <section className="playground">
      <h2>둘러보기</h2>
      <div className="playground-grid">
        <PlaygroundCard title="블로그" href="/notes/"
          meta={posts[0]?.title} symbol="journal"/>
        <PlaygroundCard title="쿼리 실험실" symbol="terminal"/>
        <PlaygroundCard title="클립보드" symbol="copy" href="/clipboard/" meta="로그인 필요"/>
      </div>
    </section>
  </Shell>;
}
