import test from 'node:test';
import assert from 'node:assert/strict';
import {cookieFor, eventRow, pageRequest, requestUrl, visitorOf} from '../lib/visit.js';

const visitor = '3f0c1d2e-aaaa-4bbb-8ccc-0123456789ab';
const sent = {event:'view', view_id:'a41c0000-aaaa-4bbb-8ccc-0123456789ab', url:'https://hojinlee.com/notes/a/?utm=1', referrer:'https://www.google.com/'};

const from = headers => ({visitor, headers:new Headers(headers)});

test('받은 값은 고치지 않고 한 줄로 만든다', () => {
  assert.deepEqual(eventRow(sent, from({'x-vercel-ip-country':'KR', 'user-agent':'curl/8.1', 'x-forwarded-for':'203.0.113.7'})),
    {...sent, country:'KR', user_agent:'curl/8.1', detail:undefined, ip_address:'203.0.113.7', headers:{'x-vercel-ip-country':'KR'}, visitor_id:visitor});
  assert.equal(eventRow({...sent, referrer:''}, from({})).referrer, null);
  for (const value of [undefined, '', 'unknown']) assert.equal(eventRow(sent, from(value === undefined ? {} : {'x-forwarded-for':value})).ip_address, null);
  assert.equal(eventRow(sent, from({'x-forwarded-for':'2001:db8::1, 10.0.0.1'})).ip_address, '2001:db8::1');
});

test('머리글은 방문자에 대한 것만, 열 때만 적는다', () => {
  const all = {'x-vercel-ip-city':'Seoul', 'sec-ch-ua-model':'"SM-S921N"', 'accept-language':'ko-KR', 'x-vercel-ja4-digest':'t13d', 'x-requested-with':'com.kakao.talk'};
  const other = {authorization:'Bearer me', cookie:'visitor_id=1', 'x-vercel-oidc-token':'a', 'x-vercel-sc-headers':'{}', 'x-vercel-proxy-signature':'a', forwarded:'sig=a', host:'hojinlee.com'};
  assert.deepEqual(eventRow(sent, from({...all, ...other})).headers, all);
  assert.ok(!('headers' in eventRow({...sent, event:'leave'}, from(all))));
});

test('로그인한 줄에는 방문자 번호가 없다', () => {
  assert.ok(!('visitor_id' in eventRow(sent, {visitor:null, headers:new Headers()})));
});

test('쿠키가 있으면 같은 방문자, 없거나 이상하면 새 방문자', () => {
  assert.equal(visitorOf(visitor), visitor);
  for (const value of [undefined, '', 'me']) assert.match(visitorOf(value), /^[0-9a-f-]{36}$/);
  assert.match(cookieFor(visitor), /^visitor_id=3f0c.*Max-Age=31536000; HttpOnly/);
});

test('페이지 요청만 hit으로 적고, 무엇을 달라는지 모르는 요청도 적는다', () => {
  const asks = value => pageRequest(new Headers(value ? {'sec-fetch-dest':value} : {}));
  assert.deepEqual(['document', 'iframe', undefined, 'empty', 'image', 'script'].map(asks), [true, true, true, false, false, false]);
  assert.equal(requestUrl('hojinlee.com', new URL('https://x/admin/google/callback/?code=secret&a=1')), 'https://hojinlee.com/admin/google/callback/?a=1');
  assert.deepEqual(eventRow({...sent, event:'hit'}, {headers:new Headers({'accept-language':'ko'})}).headers, {'accept-language':'ko'});
});
