// 받은 것을 원본 한 줄로 만든다(app/visit/route.js와 proxy.js가 쓴다). 받은 값은 고르거나 고치지 않는다.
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
  // 한 번 연 동안 같은 값이라 열 때와 요청에만 적는다.
  if (event === 'view' || event === 'hit') row.headers = Object.fromEntries([...headers].filter(([name]) => about.test(name)));
  return visitor ? {...row, visitor_id:visitor} : row;
}

// 서버에 온 요청에서 적을 것: 페이지를 달라는 것. 브라우저가 화면 조각(그림, 코드, 글 조각)을 가져오는 것은 sec-fetch-dest에 그렇게 적혀 온다.
// 이 머리글이 없는 것(오래된 브라우저, 봇, 프로그램)은 무엇을 달라는지 모르므로 모두 적는다.
export const pageRequest = headers => ['document', 'iframe', 'frame', 'embed', 'object', null].includes(headers.get('sec-fetch-dest'));

// 요청한 주소. 로그인할 때 한 번 쓰는 값은 주소에서 뺀다.
export function requestUrl(host, {protocol, pathname, search}) {
  const url = new URL(`${protocol}//${host}${pathname}${search}`);
  for (const name of ['code', 'token', 'token_hash', 'access_token', 'refresh_token', 'authorization_id']) if (url.searchParams.has(name)) url.searchParams.delete(name);
  return url.href;
}

// 원본에 한 줄 더한다. login: 로그인 토큰(있으면 DB가 계정을 붙인다)
export const saveEvent = ({url, key, login}, row) => fetch(url + '/rest/v1/page_events', {
  method:'POST', cache:'no-store', body:JSON.stringify(row),
  headers:{apikey:key, ...login && {Authorization:login}, 'Content-Type':'application/json', 'Content-Profile':'blog', Prefer:'return=minimal'},
});
