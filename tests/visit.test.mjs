import test from 'node:test';
import assert from 'node:assert/strict';
import {cookieFor, eventRow, visitorOf} from '../lib/visit.js';

const visitor = '3f0c1d2e-aaaa-4bbb-8ccc-0123456789ab';
const sent = {event:'view', view_id:'a41c0000-aaaa-4bbb-8ccc-0123456789ab', url:'https://hojinlee.com/notes/a/?utm=1', referrer:'https://www.google.com/'};

test('받은 값은 고치지 않고 한 줄로 만든다', () => {
  assert.deepEqual(eventRow(sent, {visitor, country:'KR', userAgent:'curl/8.1'}),
    {...sent, country:'KR', user_agent:'curl/8.1', detail:undefined, visitor_id:visitor});
  assert.equal(eventRow({...sent, referrer:''}, {visitor}).referrer, null);
});

test('로그인한 줄에는 방문자 번호가 없다', () => {
  assert.ok(!('visitor_id' in eventRow(sent, {visitor:null})));
});

test('쿠키가 있으면 같은 방문자, 없거나 이상하면 새 방문자', () => {
  assert.equal(visitorOf(visitor), visitor);
  for (const value of [undefined, '', 'me']) assert.match(visitorOf(value), /^[0-9a-f-]{36}$/);
  assert.match(cookieFor(visitor), /^visitor_id=3f0c.*Max-Age=31536000; HttpOnly/);
});
