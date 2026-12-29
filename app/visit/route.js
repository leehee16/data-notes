// 페이지를 열고 떠난 것을 받아 원본 blog.page_events에 한 줄 적는다. 보내는 곳은 public/visit-events.js.
// 봇이나 없는 주소도 고르지 않고 적는다. 무엇을 셀지는 DB의 뷰 blog.page_view_details가 정한다.
import { publicSettings } from '../../lib/settings';
import { cookieFor, eventRow, saveEvent, visitorCookie, visitorOf } from '../../lib/visit';

export async function POST(request) {
  let sent;
  try { sent = JSON.parse(await request.text()) ?? {}; } catch { return new Response(null, {status:400}); }
  // 작업공간은 로그인 토큰을 보내고 DB가 계정을 붙인다. 나머지는 쿠키로 알아보는 방문자다.
  const login = request.headers.get('authorization');
  const visitor = login ? null : visitorOf(request.cookies.get(visitorCookie)?.value);
  const row = eventRow(sent, {visitor, headers:request.headers});
  const {url, publishable_key:key} = await publicSettings();
  const saved = await saveEvent({url, key, login}, row);
  if (!saved.ok) {
    console.error('Could not save the visit:', saved.status, await saved.text());
    return new Response(null, {status:saved.status});
  }
  return new Response(null, {status:204, headers:visitor ? {'Set-Cookie':cookieFor(visitor)} : {}});
}
