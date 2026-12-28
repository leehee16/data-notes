import {Shell} from '../Shell';
import Archive from './Archive';
import {getPosts,topicsOf} from '../../lib/posts';
export const dynamic='force-dynamic';
export const metadata={title:'전체 글',description:'제목과 설명으로 검색하거나 카테고리별로 글을 탐색하세요.'};
export default async function Page({searchParams}) {
  const posts=await getPosts();
  const query=await searchParams;
  return <Shell active="전체 글"><h1>전체 글</h1><Archive posts={posts.map(({html,picture,...info})=>info)} topics={topicsOf(posts)} initial={query}/></Shell>;
}
