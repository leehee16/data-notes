// /visit/가 받은 것을 원본 한 줄로 만든다(app/visit/route.js가 쓴다). 받은 값은 고르거나 고치지 않는다.
import {isIP} from 'node:net';

export const visitorCookie = 'visitor_id';
const year = 60 * 60 * 24 * 365;

// 쿠키에 적힌 방문자 번호. 처음 왔거나 번호가 아니면 새 번호
export const visitorOf = value => /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(value ?? '') ? value : crypto.randomUUID();
// 올 때마다 다시 1년. 브라우저의 코드는 읽지 못하고 /visit/에만 온다.
export const cookieFor = visitor => `${visitorCookie}=${visitor}; Path=/visit/; Max-Age=${year}; HttpOnly; Secure; SameSite=Lax`;

// 방문자에 대해 알려 주는 머리글: Vercel이 IP로 찾은 위치, 브라우저가 스스로 보내는 기기·언어. 로그인 토큰과 쿠키는 넣지 않는다.
const about = /^(x-vercel-(ip-|ja4|waf-source)|sec-|accept|x-requested-with$|dnt$|save-data$|priority$|referer$|origin$|via$)/;

export function eventRow({event, view_id, url, referrer, detail}, {visitor, headers}) {
  const ip = headers.get('x-forwarded-for')?.split(',')[0].trim();
  const row = {event, view_id, url, referrer:referrer || null, country:headers.get('x-vercel-ip-country'), user_agent:headers.get('user-agent'), detail,
    ip_address:isIP(ip ?? '') ? ip : null};
  // 떠날 때도 같은 값이라 열 때만 적는다.
  if (event === 'view') row.headers = Object.fromEntries([...headers].filter(([name]) => about.test(name)));
  return visitor ? {...row, visitor_id:visitor} : row;
}
