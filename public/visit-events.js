// 사이트에서 일어난 일을 /visit/에 알리는 곳은 이 파일 하나다. 받는 곳은 app/visit/route.js.
// 공개 페이지의 틀(app/layout.jsx)과 작업공간의 틀(lib/workspace-shell.js)이 불러온다. 주소가 바뀌는 것을 여기서 직접 보므로
// 화면을 더하거나 고칠 때 기록 코드를 넣지 않는다. 못 적어도 화면은 그대로 쓴다.
//   view: 페이지가 화면에 보였다(기기·화면·언어). leave: 화면에서 사라졌다(본 시간과 내린 곳)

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

export function recordVisits(win) {
  const {document:doc, location, history, navigator, performance, crypto} = win, page = doc.documentElement;
  const workspace = Boolean(doc.querySelector('#private-workspace'));
  let view = null, waiting = false, opened = null; // waiting: 열었지만 아직 알리지 않음. opened: 마지막으로 연 자리
  let from = doc.referrer;

  function session() {
    for (const name of ['localStorage', 'sessionStorage']) {
      try { const saved = JSON.parse(win[name].getItem(sessionKey)); if (saved) return saved; } catch {}
    }
    return null;
  }
  // 작업공간은 주인으로 로그인한 것만, 공개 페이지는 로그인하지 않은 브라우저만 적는다.
  // 로그인이 낡았으면 작업공간이 새로 받을 때까지 'wait'
  function permission(saved = session()) {
    if (!workspace) return saved ? 'no' : 'yes';
    if (!saved || saved.expires_at * 1000 <= Date.now()) return 'wait';
    return saved.user?.app_metadata?.blog_admin === true ? 'yes' : 'no';
  }

  function send(event, more) {
    const body = JSON.stringify({event, view_id:view.id, url:view.url, ...more});
    if (workspace) win.fetch('/visit/', {method:'POST', body, keepalive:true, headers:{Authorization:'Bearer ' + view.token}}).catch(() => {});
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
      const allowed = permission();
      if (allowed === 'wait') { later = win.setTimeout(show, 300); return; }
      waiting = false;
      if (allowed === 'no') return;
      view = {id:crypto.randomUUID(), url:address(), token:session()?.access_token, shown:0, since:null, scroll:0, fits:false};
      send('view', {referrer:from, detail:browserValues(win)});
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
    view.token = session()?.access_token ?? view.token; // 로그아웃으로 떠날 때는 가지고 있던 것
    send('leave', {detail:{visible_seconds:Math.round(view.shown / 1000), scroll_percent:view.fits ? 100 : view.scroll}});
  }
  function open() {
    leave();
    view = null;
    opened = place();
    waiting = true;
    show();
  }
  // 팝업은 주소를 바꾸지 않고 방문 기록만 만든다. 그때는 새로 연 것이 아니다.
  const moved = () => { if (place() !== opened) open(); };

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
  win.addEventListener('pagehide', () => { leave(); view = null; });
  // 뒤로 가기로 되살아난 페이지도 다시 연 것이다. 작업공간은 되살아나면 스스로 새로고침한다.
  win.addEventListener('pageshow', event => { if (event.persisted && !workspace) { from = doc.referrer; open(); } });
  win.addEventListener('scroll', scrolled, {passive:true});
  if (win.ResizeObserver) new win.ResizeObserver(fit).observe(page);
  open();
}

if (typeof window !== 'undefined') recordVisits(window);
