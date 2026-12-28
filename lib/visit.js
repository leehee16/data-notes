// /visit/가 받은 것을 원본 한 줄로 만든다(app/visit/route.js가 쓴다). 받은 값은 고르거나 고치지 않는다.
export const visitorCookie = 'visitor_id';
const year = 60 * 60 * 24 * 365;

// 쿠키에 적힌 방문자 번호. 처음 왔거나 번호가 아니면 새 번호
export const visitorOf = value => /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(value ?? '') ? value : crypto.randomUUID();
// 올 때마다 다시 1년. 브라우저의 코드는 읽지 못하고 /visit/에만 온다.
export const cookieFor = visitor => `${visitorCookie}=${visitor}; Path=/visit/; Max-Age=${year}; HttpOnly; Secure; SameSite=Lax`;

export function eventRow({event, view_id, url, referrer, detail}, {visitor, country, userAgent}) {
  const row = {event, view_id, url, referrer:referrer || null, country, user_agent:userAgent, detail};
  return visitor ? {...row, visitor_id:visitor} : row;
}
