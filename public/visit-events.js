// 사이트에서 일어난 일을 /visit/에 알리는 곳은 이 파일 하나다. 받는 곳은 app/visit/route.js.
// 공개 페이지의 틀(app/layout.jsx)과 작업공간의 틀(lib/workspace-shell.js)이 불러온다. 주소가 바뀌는 것을 여기서 직접 보므로
// 화면을 더하거나 고칠 때 기록 코드를 넣지 않는다. 못 적어도 화면은 그대로 쓴다.
//   view: 페이지가 화면에 보였다(기기·화면·언어). leave: 화면에서 사라졌다(본 시간과 내린 곳)
//   click: 무엇을 눌렀다. search: 전체 글에서 찾고 걸렀다. request: 작업공간이 DB에 저장이나 함수 부르기를 보냈다(읽기만 하는 함수인지는 DB의 뷰가 가린다)
//   hit(페이지 요청)은 브라우저가 아니라 서버의 proxy.js가 적는다. 첫 view의 detail.hit_id가 그 요청이다.
// 로그인한 브라우저는 계정으로, 아니면 방문자로 적힌다. 작업공간에서 누른 줄의 내용과 보낸 내용은 적지 않고 이름만 적는다.

// 세션 키는 admin/auth-session.js의 authStorageKey와 같다.
const sessionKey = 'data-notes-admin';

// 브라우저가 알려 주는 기기·화면·언어. 모르는 값은 undefined라 빠진다. 하나를 못 읽어도 여는 것은 적는다.
export function browserValues(win) {
  const {document:doc, navigator, screen, performance} = win;
  const values = {
    title:() => doc.title, navigation:() => performance.getEntriesByType('navigation')[0]?.type,
    languages:() => navigator.languages, time_zone:() => new win.Intl.DateTimeFormat().resolvedOptions().timeZone,
    screen_width:() => screen.width, screen_height:() => screen.height, viewport_width:() => win.innerWidth, viewport_height:() => win.innerHeight, pixel_ratio:() => win.devicePixelRatio,
    touch_points:() => navigator.maxTouchPoints, color_scheme:() => win.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light',
    connection:() => navigator.connection?.effectiveType, device_memory:() => navigator.deviceMemory, cpu_cores:() => navigator.hardwareConcurrency,
    platform:() => navigator.platform, webdriver:() => navigator.webdriver,
  };
  return Object.fromEntries(Object.entries(values).map(([name, read]) => { try { return [name, read()]; } catch { return [name, undefined]; } }));
}

// 누른 것: 모양 이름, 적힌 글자, 링크면 주소. 작업공간의 글자는 공통 부품(button, ui-…)에 적힌 것만 남기고, 줄이나 그림처럼 내용이 적힌 것은 모양 이름만 남긴다.
export function clicked(target, workspace) {
  const node = target.closest?.('button, a, summary, input, select, [role="button"]');
  if (!node) return null;
  const parts = [...node.classList], common = parts.some(name => name === 'button' || name.startsWith('ui-'));
  const name = common || !workspace ? (node.textContent.trim().replace(/\s+/g, ' ') || node.ariaLabel || '').slice(0, 80) : '';
  return {element:[node.tagName.toLowerCase(), ...parts].join('.'), ...name && {name}, ...node.href && {href:node.href}};
}

const actions = {PATCH:'update', DELETE:'delete', PUT:'upsert'};
// Supabase로 보내는 요청 하나 → {action, target}. 표에서 읽는 것과 로그인, 다른 곳으로 가는 것은 null
export function requested(input, init = {}, base) {
  const url = new URL(input.url ?? input, base), method = (init.method ?? input.method ?? 'GET').toUpperCase();
  if (!url.hostname.endsWith('.supabase.co') || ['GET', 'HEAD', 'OPTIONS'].includes(method)) return null;
  const [, area, name, last] = /^\/(rest|functions|storage)\/v1\/([^/]+)\/?([^/]*)/.exec(url.pathname) ?? [];
  const headers = new Headers(init.headers ?? input.headers), schema = headers.get('content-profile') ?? 'public';
  if (area === 'rest') {
    if (name === 'rpc') return {action:'call', target:`${schema}.${last}`};
    return {action:actions[method] ?? (/resolution=/.test(headers.get('prefer')) ? 'upsert' : 'insert'), target:`${schema}.${name}`};
  }
  if (area === 'functions') {
    let op;
    try { op = JSON.parse(init.body).op; } catch {}
    return {action:'call', target:'functions.' + name, ...typeof op === 'string' && {op}};
  }
  if (area === 'storage' && name === 'object' && !['sign', 'list', 'info'].includes(last)) return {action:method === 'DELETE' ? 'delete' : 'upload', target:'storage.' + last};
  return null;
}

export function recordVisits(win) {
  const {document:doc, location, history, navigator, performance, crypto} = win, page = doc.documentElement;
  const workspace = Boolean(doc.querySelector('#private-workspace'));
  let view = null, waiting = null, opened = null; // waiting: 열었지만 아직 알리지 않은 주소. opened: 마지막으로 연 자리
  let from = doc.referrer;
  // proxy.js가 응답에 붙인 요청 번호. 이 문서를 처음 연 view에만 적는다.
  let hit = performance.getEntriesByType?.('navigation')[0]?.serverTiming?.find(({name}) => name === 'hit')?.description;

  function session() {
    for (const name of ['localStorage', 'sessionStorage']) {
      try { const saved = JSON.parse(win[name].getItem(sessionKey)); if (saved) return saved; } catch {}
    }
    return null;
  }
  const fresh = saved => Boolean(saved) && saved.expires_at * 1000 > Date.now();

  const ask = win.fetch;
  // 작업공간은 계정으로 보낸다. 공개 페이지도 로그인이 살아 있으면 계정으로, 낡았으면(여기서는 새로 받지 않는다) 누구의 로그인인지 적어 방문자로 보낸다.
  function send(event, {detail, ...more} = {}, of = view) {
    const saved = session(), login = workspace || fresh(saved);
    const body = JSON.stringify({event, view_id:of.id, url:of.url, ...more, detail:login || !saved ? detail : {...detail, login_user:saved.user?.id}});
    if (login) ask.call(win, '/visit/', {method:'POST', body, keepalive:true, headers:{Authorization:'Bearer ' + (saved?.access_token ?? of.token)}}).catch(() => {});
    else navigator.sendBeacon('/visit/', body);
  }

  // 내릴 데가 없는 페이지는 다 보인 것이다. 내용이 늦게 들어오면 달라지므로 크기가 바뀔 때마다 본다.
  const below = () => page.scrollHeight - win.innerHeight;
  function fit() { if (view) view.fits = below() <= 1; }
  function scrolled() {
    fit();
    if (view && !view.fits) view.scroll = Math.max(view.scroll, Math.min(100, Math.round(win.scrollY / below() * 100)));
  }

  const address = () => location.origin + location.pathname + location.search;
  // 무엇이 바뀌면 다른 페이지인가. 공개 페이지의 물음표 뒤는 전체 글의 검색과 거르기라 같은 페이지다.
  const place = () => location.pathname + (workspace ? location.search : '');
  let later;
  function show() {
    win.clearTimeout(later);
    if (doc.visibilityState !== 'visible') return;
    if (waiting) {
      // 작업공간은 로그인하거나 낡은 로그인을 새로 받을 때까지 기다린다.
      if (workspace && !fresh(session())) { later = win.setTimeout(show, 300); return; }
      view = {id:crypto.randomUUID(), url:waiting, token:session()?.access_token, shown:0, since:null, scroll:0, fits:false};
      send('view', {referrer:from, detail:{...browserValues(win), hit_id:hit}});
      waiting = null;
      hit = undefined;
      from = view.url;
      fit();
    }
    if (view) view.since ??= performance.now();
  }
  // 본 시간과 내린 곳은 한 번 연 동안 이어서 센다. 다른 탭에 다녀오면 leave가 여러 줄이고 마지막 줄이 전체다.
  function leave() {
    if (!view || view.since === null) return;
    view.shown += performance.now() - view.since;
    view.since = null;
    send('leave', {detail:{visible_seconds:Math.round(view.shown / 1000), scroll_percent:view.fits ? 100 : view.scroll}});
  }
  function open(run = show) {
    if (waiting) show(); // 아직 알리지 못한 앞 페이지
    found();
    leave();
    view = null;
    opened = place();
    query = location.search;
    waiting = address();
    run();
  }
  // 전체 글에서 찾는 말과 거르기. 글자마다 바뀌므로 1초 쉬면 적는다.
  let query, asking;
  function found() {
    if (!asking) return;
    win.clearTimeout(asking);
    asking = null;
    if (view) send('search', {detail:Object.fromEntries(new URLSearchParams(query))});
  }
  // 팝업은 주소를 바꾸지 않고 방문 기록만 만든다. 그때는 새로 연 것이 아니다. 화면이 제목을 바꾼 뒤에 알리도록 한 박자 늦춘다.
  function moved() {
    if (place() !== opened) return open(() => { later = win.setTimeout(show, 0); });
    if (workspace || location.search === query) return;
    query = location.search;
    win.clearTimeout(asking);
    asking = win.setTimeout(found, 1000);
  }

  for (const name of ['pushState', 'replaceState']) {
    const change = history[name];
    history[name] = function (...args) {
      const result = change.apply(this, args);
      moved();
      return result;
    };
  }
  win.addEventListener('popstate', moved);
  doc.addEventListener('visibilitychange', () => { if (doc.visibilityState === 'visible') show(); else leave(); });
  win.addEventListener('pagehide', () => { if (waiting) show(); found(); leave(); view = null; });
  // 뒤로 가기로 되살아난 페이지도 다시 연 것이다. 작업공간은 되살아나면 스스로 새로고침한다.
  win.addEventListener('pageshow', event => { if (event.persisted && !workspace) { from = doc.referrer; open(); } });
  win.addEventListener('scroll', scrolled, {passive:true});
  if (win.ResizeObserver) new win.ResizeObserver(fit).observe(page);
  doc.addEventListener('click', event => {
    const detail = view && clicked(event.target, workspace);
    if (detail) send('click', {detail});
  }, {capture:true});
  // 작업공간의 모든 요청이 지나는 곳. 답이 온 뒤에 적어서 저장됐는지(status)도 남는다. 답이 없으면 0
  if (workspace) win.fetch = (input, init) => {
    const answer = ask.call(win, input, init);
    let detail = null;
    try { detail = view && requested(input, init, location.href); } catch {}
    if (detail) {
      const of = view, done = status => send('request', {detail:{...detail, status}}, of);
      answer.then(({status}) => done(status), () => done(0));
    }
    return answer;
  };
  open();
}

if (typeof window !== 'undefined') recordVisits(window);
