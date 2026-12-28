// 공개 사이트를 연 기록을 한 줄 적는다(blog.page_views). 보내는 곳은 app/CountVisit.jsx.
// 운영 주소에서만 적는다. 미리보기에서 연 것은 세지 않는다.
import { getPosts } from '../../lib/posts';
import { publicSettings } from '../../lib/settings';
import { publicSiteOrigin } from '../../lib/public-url';
import { visitRow } from '../../lib/visit';

const done = () => new Response(null, {status:204});

export async function POST(request) {
  const host = new URL(publicSiteOrigin()).host;
  if (request.headers.get('host') !== host) return done();
  const visit = visitRow(await request.text(), {userAgent:request.headers.get('user-agent'), host});
  if (!visit) return done();
  // 없는 주소를 연 것은 적지 않는다.
  if (visit.slug && !(await getPosts()).some(post => post.slug === visit.slug)) return done();
  const {url, publishable_key:key} = await publicSettings();
  const saved = await fetch(url + '/rest/v1/page_views', {
    method:'POST', cache:'no-store', body:JSON.stringify(visit.row),
    headers:{apikey:key, 'Content-Type':'application/json', 'Content-Profile':'blog', Prefer:'return=minimal'},
  });
  if (!saved.ok) throw new Error('Could not save the visit: ' + saved.status);
  return done();
}
