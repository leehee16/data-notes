import test from 'node:test';
import assert from 'node:assert/strict';
import {browserValues, recordVisits} from '../public/visit-events.js';

// 브라우저 흉내. at: 주소, saved: 저장된 로그인
function browser({at = '/', workspace = false, saved = null, visible = true, height = 3000} = {}) {
  const sent = [], on = {}, timers = [];
  let time = 0;
  const listen = (name, run) => (on[name] ??= []).push(run);
  const location = {origin:'https://hojinlee.com', pathname:'', search:''};
  const go = to => { const url = new URL(to, location.origin); location.pathname = url.pathname; location.search = url.search; };
  go(at);
  const store = {value:saved && JSON.stringify(saved)};
  const move = (state, _, to) => { if (to) go(to); };
  const win = {
    location, innerHeight:1000, scrollY:0, crypto:globalThis.crypto, performance:{now:() => time},
    history:{pushState:move, replaceState:move},
    document:{referrer:'https://www.google.com/', visibilityState:visible ? 'visible' : 'hidden', documentElement:{scrollHeight:height},
      querySelector:() => workspace ? {} : null, addEventListener:listen},
    localStorage:{getItem:() => store.value}, sessionStorage:{getItem:() => null},
    navigator:{sendBeacon:(to, body) => sent.push({to, ...JSON.parse(body)})},
    fetch:(to, {body, headers}) => { sent.push({to, login:headers.Authorization, ...JSON.parse(body)}); return Promise.resolve(); },
    addEventListener:listen, setTimeout:run => timers.push(run), clearTimeout() { timers.length = 0; },
  };
  const fire = (name, event = {}) => { for (const run of on[name] ?? []) run(event); };
  return {win, sent, fire, store, pass:seconds => { time += seconds * 1000; }, tick:() => { for (const run of timers.splice(0)) run(); },
    scroll(to) { win.scrollY = to; fire('scroll'); }, back(to) { go(to); fire('popstate'); },
    see(value) { win.document.visibilityState = value ? 'visible' : 'hidden'; fire('visibilitychange'); }};
}
const owner = (token = 'me', minutes = 30) => ({access_token:token, expires_at:Date.now() / 1000 + minutes * 60, user:{app_metadata:{blog_admin:true}}});
const brief = sent => sent.map(({event, url, detail}) => [event, url.replace('https://hojinlee.com', ''), event === 'leave' ? [detail.visible_seconds, detail.scroll_percent] : undefined]);

test('열면 view, 사라지면 leave. 돌아왔다 떠나면 이어서 더한다', () => {
  const b = browser({at:'/notes/a/?utm=1'});
  recordVisits(b.win);
  b.pass(10); b.scroll(1600); b.scroll(200); b.see(false);
  b.pass(600); b.see(true); b.pass(5); b.see(false); b.fire('pagehide');
  assert.deepEqual(brief(b.sent), [['view', '/notes/a/?utm=1', undefined], ['leave', '/notes/a/?utm=1', [10, 80]], ['leave', '/notes/a/?utm=1', [15, 80]]]);
  assert.equal(b.sent[0].referrer, 'https://www.google.com/');
  assert.equal(new Set(b.sent.map(row => row.view_id)).size, 1);
});

test('사이트 안에서 옮기면 앞 페이지를 떠나고 새 페이지를 연다. 팝업과 거르기는 아니다', () => {
  const b = browser();
  recordVisits(b.win);
  b.pass(3); b.win.history.pushState({}, '', '/notes/'); b.win.history.replaceState({}, '', '/notes/?q=a'); b.win.history.pushState({}, '');
  b.pass(4); b.back('/');
  assert.deepEqual(brief(b.sent).map(([event, url]) => event + ' ' + url), ['view /', 'leave /', 'view /notes/', 'leave /notes/', 'view /']);
  assert.equal(b.sent[2].referrer, 'https://hojinlee.com/');
});

test('뒤에서 미리 연 탭은 볼 때 적고, 되살아난 페이지는 다시 연 것이다', () => {
  const b = browser({visible:false});
  recordVisits(b.win);
  assert.equal(b.sent.length, 0);
  b.see(true); b.fire('pagehide'); b.see(false); b.see(true); b.fire('pageshow', {persisted:true});
  assert.deepEqual(b.sent.map(row => row.event), ['view', 'leave', 'view']);
});

test('내릴 데가 없는 페이지는 다 본 것이다', () => {
  const b = browser({height:900});
  recordVisits(b.win); b.fire('pagehide');
  assert.equal(b.sent[1].detail.scroll_percent, 100);
});

test('작업공간은 주인의 로그인으로 적고, 글마다 따로 적는다', () => {
  const b = browser({at:'/admin/?view=editor', workspace:true, saved:owner()});
  recordVisits(b.win);
  b.win.history.pushState({}, '', '/admin/?view=editor&read=7');
  b.win.history.replaceState({}, '', '/admin/?view=editor&edit=7');
  b.store.value = null; b.fire('pagehide');
  assert.deepEqual(b.sent.map(row => row.event + ' ' + new URL(row.url).search), ['view ?view=editor', 'leave ?view=editor', 'view ?view=editor&read=7', 'leave ?view=editor&read=7', 'view ?view=editor&edit=7', 'leave ?view=editor&edit=7']);
  assert.ok(b.sent.every(row => row.login === 'Bearer me'));
});

test('낡은 로그인은 새로 받을 때까지 기다린다', () => {
  const b = browser({workspace:true, saved:owner('old', -1)});
  recordVisits(b.win); b.tick();
  assert.equal(b.sent.length, 0);
  b.store.value = JSON.stringify(owner('new')); b.tick();
  assert.equal(b.sent[0].login, 'Bearer new');
});

test('에이전트 계정과 로그인한 브라우저의 공개 페이지는 적지 않는다', () => {
  const agent = {...owner(), user:{app_metadata:{areas:{}}}};
  for (const options of [{workspace:true, saved:agent}, {saved:owner()}]) {
    const b = browser(options);
    recordVisits(b.win); b.pass(3); b.fire('pagehide');
    assert.equal(b.sent.length, 0);
  }
});

test('열 때 기기·화면·언어를 같이 적고, 못 읽는 값은 뺀다', () => {
  const b = browser();
  Object.assign(b.win, {Intl, innerWidth:390, devicePixelRatio:3, screen:{width:390, height:844}, matchMedia:() => ({matches:true})});
  Object.assign(b.win.navigator, {languages:['ko-KR', 'en'], maxTouchPoints:5, platform:'iPhone', webdriver:false});
  recordVisits(b.win);
  const {time_zone, ...detail} = b.sent[0].detail;
  assert.equal(typeof time_zone, 'string');
  assert.deepEqual(detail, {languages:['ko-KR', 'en'], screen_width:390, screen_height:844, viewport_width:390, viewport_height:1000, pixel_ratio:3, touch_points:5, color_scheme:'dark', platform:'iPhone', webdriver:false});
  assert.equal(browserValues(browser().win).screen_width, undefined);
});
