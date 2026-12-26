// 홈 관리가 고를 글 목록: 지금 공개된 글, 최신순. 공개 글이라 로그인을 보지 않는다.
import {getPosts} from '../../../lib/posts';
export const dynamic='force-dynamic';
export async function GET(){return Response.json((await getPosts()).map(({slug,title})=>({slug,title})),{headers:{'cache-control':'no-store'}});}
