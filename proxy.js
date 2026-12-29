// 서버에 온 페이지 요청을 원본 blog.page_events에 hit 한 줄로 적는다. 화면 코드를 실행하지 않는 봇과 없는 주소도 여기서는 남는다.
// 응답을 보낸 뒤에 적으므로 화면은 기다리지 않고, 못 적어도 화면은 그대로 나간다.
// 요청 번호를 Server-Timing으로 돌려주면 public/visit-events.js가 view의 detail.hit_id에 적는다. hit_id가 이어지지 않은 요청은 화면 코드를 실행하지 않은 것이다.
import { NextResponse } from 'next/server';
import { eventRow, pageRequest, requestUrl, saveEvent } from './lib/visit';

async function save(id, {headers, method, nextUrl}) {
  const row = eventRow({event:'hit', view_id:id, url:requestUrl(headers.get('host'), nextUrl), referrer:headers.get('referer'), detail:{method}}, {headers});
  const saved = await saveEvent({url:process.env.VISIT_DB_URL, key:process.env.VISIT_DB_KEY}, row);
  if (!saved.ok) throw new Error(`${saved.status} ${await saved.text()}`);
}

export function proxy(request, event) {
  const response = NextResponse.next();
  if (!pageRequest(request.headers)) return response;
  const id = crypto.randomUUID();
  event.waitUntil(save(id, request).catch(error => console.error('Could not save the hit:', error)));
  response.headers.set('Server-Timing', `hit;desc="${id}"`);
  return response;
}

// 화면을 이루는 우리 파일, 기록을 받는 /visit/, Vercel이 받는 /_vercel/(속도 측정)은 빼고 모든 주소
export const config = {matcher:['/((?!_next/|_vercel/|admin-assets/|covers/|images/|sign-in/|visit/|[^/]+\\.(?:js|css|woff2)$).*)']};
