import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile, readdir} from 'node:fs/promises';
import {clicked, recordVisits, requested} from '../public/visit-events.js';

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
    fetch:(to, {body, headers} = {}) => { if (to === '/visit/') sent.push({to, login:headers.Authorization, ...JSON.parse(body)}); return Promise.resolve({status:204}); },
    addEventListener:listen, setTimeout:run => timers.push(run), clearTimeout() { timers.length = 0; },
  };
  const fire = (name, event = {}) => { for (const run of on[name] ?? []) run(event); };
  return {win, sent, fire, store, pass:seconds => { time += seconds * 1000; }, tick:() => { for (const run of timers.splice(0)) run(); },
    scroll(to) { win.scrollY = to; fire('scroll'); }, back(to) { go(to); fire('popstate'); },
    see(value) { win.document.visibilityState = value ? 'visible' : 'hidden'; fire('visibilitychange'); }};
}
const owner = (token = 'me', minutes = 30) => ({access_token:token, expires_at:Date.now() / 1000 + minutes * 60, user:{app_metadata:{blog_admin:true}}});
const brief = sent => sent.map(({event, url, detail}) => [event, url.replace('https://hojinlee.com', ''), detail && [detail.visible_seconds, detail.scroll_percent]]);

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

const node = (tagName, className, textContent) => { const it = {tagName, classList:className.split(' ').filter(Boolean), textContent, closest:() => it}; return it; };
test('누른 것은 공통 부품의 글자와 모양 이름만 남긴다', () => {
  assert.deepEqual(clicked(node('BUTTON', 'button button-small', ' 보관 ')), {element:'button.button.button-small', name:'보관'});
  assert.deepEqual(clicked(node('BUTTON', 'visit-row', '내가 적은 글')), {element:'button.visit-row'});
  assert.equal(clicked({closest:() => null}), null);
});

test('저장과 함수 부르기를 표 이름으로 남기고, 읽기와 로그인은 뺀다', () => {
  const db = 'https://a.supabase.co', ask = (path, init) => requested(db + path, init, 'https://hojinlee.com/');
  const clip = {'Content-Profile':'clipboard'};
  assert.deepEqual(ask('/rest/v1/items?id=eq.3', {method:'PATCH', headers:clip}), {action:'update', target:'clipboard.items'});
  assert.deepEqual(ask('/rest/v1/items', {method:'POST', headers:clip}), {action:'insert', target:'clipboard.items'});
  assert.deepEqual(ask('/rest/v1/items', {method:'POST', headers:{...clip, Prefer:'resolution=merge-duplicates'}}), {action:'upsert', target:'clipboard.items'});
  assert.deepEqual(ask('/rest/v1/rpc/archive_item', {method:'POST', headers:clip}), {action:'call', target:'clipboard.archive_item'});
  assert.deepEqual(ask('/functions/v1/data-fill', {method:'POST', body:'{"op":"save","answers":["비밀"]}'}), {action:'call', target:'functions.data-fill', op:'save'});
  assert.deepEqual(ask('/storage/v1/object/images/a/b.png', {method:'POST'}), {action:'upload', target:'storage.images'});
  for (const [path, init] of [['/rest/v1/items', {}], ['/auth/v1/token', {method:'POST'}], ['/storage/v1/object/sign/images/a', {method:'POST'}]]) assert.equal(ask(path, init), null, path);
  assert.equal(requested('/visit/', {method:'POST'}, 'https://hojinlee.com/'), null);
});

test('작업공간의 누름과 저장은 연 페이지에 이어 적고, 공개 페이지에서는 듣지 않는다', async () => {
  const b = browser({at:'/clipboard/', workspace:true, saved:owner()});
  recordVisits(b.win);
  b.fire('click', {target:node('BUTTON', 'button', '보관')});
  await b.win.fetch('https://a.supabase.co/rest/v1/items', {method:'DELETE'});
  await null;
  assert.deepEqual(b.sent.map(row => [row.event, row.detail]), [['view', undefined], ['click', {element:'button.button', name:'보관'}], ['request', {action:'delete', target:'public.items', status:204}]]);
  assert.equal(new Set(b.sent.map(row => row.view_id)).size, 1);
  const open = browser(), before = open.win.fetch;
  recordVisits(open.win); open.fire('click', {target:node('BUTTON', 'button', '메뉴')});
  assert.equal(open.win.fetch, before);
  assert.equal(open.sent.length, 1);
});

// 화면 틀을 새로 만들고 기록을 빠뜨리면 여기서 알려 준다. 로그인 화면은 적지 않는다.
test('화면 틀마다 기록 파일을 불러온다', async () => {
  const without = new Set(['app/admin/google/callback/route.js', 'lib/face-login.js']), shells = [];
  for (const folder of ['app', 'lib']) for (const file of await readdir(folder, {recursive:true})) {
    if (!/\.jsx?$/.test(file)) continue;
    const path = `${folder}/${file.replaceAll('\\', '/')}`, text = await readFile(path, 'utf8');
    if (/<!doctype html|<html lang/i.test(text) && !without.has(path)) shells.push([path, text.includes('/visit-events.js')]);
  }
  assert.deepEqual(shells.sort(), [['app/layout.jsx', true], ['lib/workspace-shell.js', true]]);
});
