// 통계: 방문자가 어디서 와서 무엇을 읽었는지, 봇이 무엇을 가져갔는지, 로그인한 계정이 작업공간을 어떻게 쓰는지.
// 구성은 Vercel 웹 분석을 따른다. 위의 숫자 칸(전체, 방문자, 봇, 계정)이 곧 탭이고, 고르면 그래프와 아래 상자들이 모두 그것만 센다. 상자는 모두 이름과 숫자 하나씩인 같은 줄이다.
// 어느 칸이든 세는 것은 요청(페이지를 연 것 하나하나)이라, 상자의 줄을 더하면 위의 숫자가 된다. 머문 시간과 스크롤은 줄을 누른 팝업에 있다.
// 원본은 한 표 blog.page_events이고 public/visit-events.js와 proxy.js가 보낸다. 셋으로 나누는 기준은 뷰 blog.page_visits, 숫자는 함수 visit_report·visit_list에 있다. hojinlee.com에서 연 것을 연 만큼 그대로 센다.
import {button, card, chips, el, empty, page, pageHead, pick} from '../../design/ui.js';
import {createListPager, listPageSize} from '../../design/list-pager.js';
import {createNotice} from '../../design/notice.js';
import {popup} from '../../design/popup.js';
import {audiences, barLabel, botName, browserName, clickName, clock, daysSince, deviceName, durationText, isWorkspace, labelled, orEmpty, orNull, pageName, placeName, sourceName, stack, ticks, visitsOf, whenText} from './visitors-logic.js';

const count = value => value.toLocaleString('ko-KR');
const names = {all:'전체', visitor:'방문자', bot:'봇', account:'계정'};
// 숫자 옆의 작은 글: 몇 명, 몇 개의 봇, 얼마나 썼는지
const beside = {visitor:total => `${count(total.people)}명`, bot:total => `${count(total.people)}개`, account:total => durationText(total.seconds)};
const shownRows = 7;
const mark = audience => { const node = el('i', null, 'visit-dot'); node.dataset.audience = audience; return node; };

// 줄 하나: 색으로 채운 바탕, 이름, 숫자. onClick이 있으면 누르는 줄. shown: parts의 차례대로 누구 몫인지
function line(name, value, {share, parts = [], shown = [], note, dot, onClick} = {}) {
  const row = el(onClick ? 'button' : 'div', null, 'visit-row'), label = el('span', null, 'visit-name');
  if (onClick) { row.type = 'button'; row.addEventListener('click', onClick); }
  if (share) {
    const fill = el('span', null, 'visit-fill');
    fill.style.width = share * 100 + '%';
    if (shown.length > 1) parts.forEach((part, i) => {
      if (!part) return;
      const node = el('i');
      node.dataset.audience = shown[i];
      node.style.flexGrow = part;
      fill.append(node);
    });
    row.append(fill);
  }
  if (dot) label.append(mark(dot));
  label.append(name);
  if (note) label.append(el('small', note));
  row.append(label, el('span', value, 'visit-value'));
  return row;
}

// 선 그래프. points: [{label, parts}], shown: parts의 차례. 오늘은 아직 끝나지 않아 마지막 토막을 점선으로 긋는다.
function chart(points, shown) {
  const element = el('div', null, 'visit-chart'), plot = el('div', null, 'visit-plot'), tip = el('div', null, 'visit-tip'), guide = el('i', null, 'visit-guide');
  const [, middle, top] = ticks(Math.max(...points.flatMap(({parts}) => parts))), last = points.length - 1;
  const x = i => last ? i / last * 100 : 50, y = value => 100 - value / top * 100;
  for (const value of [0, middle, top]) { const grid = el('span', count(value), 'visit-grid'); grid.style.top = y(value) + '%'; plot.append(grid); }
  const svg = (tag, attributes) => { const node = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value); return node; };
  const drawing = svg('svg', {viewBox:'0 0 100 100', preserveAspectRatio:'none', 'aria-hidden':'true'});
  shown.forEach((audience, s) => {
    const at = i => `${x(i)},${y(points[i].parts[s])}`, all = points.map((_, i) => at(i)), group = svg('g', {'data-audience':audience});
    if (last) group.append(svg('polygon', {points:`0,100 ${all.join(' ')} 100,100`}), svg('polyline', {points:all.slice(0, -1).join(' ')}), svg('polyline', {points:`${at(last - 1)} ${at(last)}`, class:'visit-today'}));
    drawing.append(group);
  });
  // 하루뿐이면 선 대신 점
  const dots = shown.map(audience => { const node = mark(audience); node.classList.add('visit-point'); return node; });
  plot.append(drawing, guide, ...dots, tip);
  const place = i => shown.forEach((_, s) => { dots[s].style.left = x(i) + '%'; dots[s].style.top = y(points[i].parts[s]) + '%'; });
  let at = last;
  function show(i) {
    at = i;
    element.dataset.on = '';
    guide.style.left = x(i) + '%';
    place(i);
    tip.style.left = x(i) + '%';
    tip.style.translate = -x(i) + '%';
    tip.replaceChildren(el('b', points[i].label), ...shown.map((audience, s) => { const row = el('span'); row.append(mark(audience), names[audience], el('b', count(points[i].parts[s]))); return row; }));
  }
  const hide = () => { delete element.dataset.on; if (!last) place(0); };
  if (!last) { element.dataset.single = ''; place(0); }
  plot.tabIndex = 0;
  plot.setAttribute('role', 'group');
  plot.setAttribute('aria-label', `날짜별 요청. ${points.map(({label, parts}) => `${label} ${parts.map((part, s) => `${names[shown[s]]} ${count(part)}`).join(' ')}`).join(', ')}`);
  const near = event => { const box = plot.getBoundingClientRect(); show(Math.max(0, Math.min(last, Math.round((event.clientX - box.left) / box.width * last)))); };
  plot.addEventListener('pointermove', near);
  plot.addEventListener('pointerdown', near);
  plot.addEventListener('pointerleave', event => { if (event.pointerType === 'mouse') hide(); });
  plot.addEventListener('blur', hide);
  plot.addEventListener('keydown', event => {
    const step = {ArrowLeft:-1, ArrowRight:1}[event.key];
    if (step) { event.preventDefault(); show(Math.max(0, Math.min(last, at + step))); }
  });
  const days = el('div', null, 'visit-days');
  points.forEach(({label}, i) => { if (labelled(i, points.length)) { const node = el('span', label); node.style.left = x(i) + '%'; days.append(node); } });
  element.append(plot, days);
  return element;
}

export function mountVisitors({client, label, features}) {
  const blog = client.schema('blog');
  const element = page(), notice = createNotice(element);
  let tab = 'all', days = 7, account = null, turn = 0, disposed = false, accounts = [], first = null, span = 7, since = null, reports = {}, persons = [], personsState = 'loading';
  const screens = [...features.map(({href}) => href), '/admin/?view=editor'];
  const titles = new Map([['/editor/new/', '새 글'], ['/admin/?view=editor', '글'], ['/admin/?view=new', '새 글'], ...features.map(({href, label:name}) => [href, name])]);
  // 고른 칸이 세는 것들
  const shown = () => tab === 'all' ? audiences : [tab];

  const head = pageHead(label), who = el('span'), body = el('div', null, 'visit-body');
  const range = pick([['7', '최근 7일'], ['30', '최근 30일'], ['all', '전체 기간']], {value:'7', label:'기간'});
  range.addEventListener('change', () => { days = range.value === 'all' ? null : Number(range.value); void load(); });
  head.actions.append(who, range);
  element.append(head.element, body);

  // 응답이 멈추면 로딩이 영원히 남지 않게 시간 제한을 건다
  const timeout = (ms = 15000) => AbortSignal.timeout(ms);
  const read = async (request, ms) => {
    const {data, error} = await request.abortSignal(timeout(ms));
    if (error) throw error;
    return data;
  };
  // 글 제목은 보조 정보다. 두 조회 모두 따로 실패를 삼키고, 통계 조회와 병렬로 돈다. 늦게 도착하면 다시 그린다.
  let titlesReady = null;
  function readTitles() {
    titlesReady ??= (async () => {
      const [drafts, files] = await Promise.all([
        orEmpty(read(blog.from('drafts').select('id,title'))),
        orEmpty(fetch('/home-manage/posts/', {cache:'no-store', signal:timeout()}).then(async response => response.ok ? (await response.json()).posts : []))
      ]);
      for (const {slug, title} of files) titles.set(`/notes/${encodeURIComponent(slug)}/`, title);
      for (const {id, title} of drafts) titles.set(`/notes/published-${id}/`, title);
      return drafts.length + files.length;
    })();
    return titlesReady;
  }
  let namesReady = null;
  function readNames() {
    namesReady ??= (async () => {
      const [logins, [oldest]] = await Promise.all([
        read(client.from('account').select('login_id,name,kind').not('login_id', 'is', null).order('kind', {ascending:false})), read(blog.from('page_events').select('received_at').order('id').limit(1))]);
      first = oldest?.received_at ?? new Date().toISOString();
      accounts = logins;
    })().catch(error => { namesReady = null; throw error; });
    return namesReady;
  }
  const nameOf = path => pageName(path, titles);
  const accountName = id => accounts.find(({login_id}) => login_id === id)?.name ?? names.account;

  // 셋을 한꺼번에 읽어 두어서 칸을 바꿀 때는 다시 읽지 않는다.
  // 통계 숫자를 먼저 그린다. 최근 방문 목록이 늦거나 실패해도 숫자는 그대로 보인다.
  async function load() {
    const mine = ++turn;
    persons = [];
    personsState = 'loading';
    notice.busy('불러오는 중…');
    const titlesPromise = readTitles();
    const namesPromise = orNull(readNames());
    try {
      // 전체 기간만 첫 기록 날짜가 필요하다. 최근 7일·30일은 계정 이름 조회를 기다리지 않는다.
      if (days === null) await namesPromise;
      const length = days ?? daysSince(first);
      // 통계 조회는 느린 응답이 15초를 넘겨도 버리지 않는다. 멈춘 응답은 30초에서 끊는다.
      const list = await Promise.all(audiences.map(audience => read(blog.rpc('visit_report', {p_days:length, p_audience:audience, p_account_id:audience === 'account' ? account : null}), 30000)));
      if (disposed || mine !== turn) return;
      reports = Object.fromEntries(audiences.map((audience, i) => [audience, list[i]]));
      [span, since] = [length, `${list[0].bars[0].from_day}T00:00:00+09:00`];
      draw();
      notice.clear();
      void loadPeople(length, mine, namesPromise);
      // 제목이 통계보다 늦게 도착하면 경로 표시를 제목으로 바꿔 다시 그린다
      void titlesPromise.then(count => { if (count && !disposed && mine === turn && reports.visitor) draw(); });
      // 계정 이름이 늦게 도착하면 계정 선택 칸과 최근 방문 이름을 다시 그린다
      void namesPromise.then(() => { if (!disposed && mine === turn && accounts.length && reports.visitor) draw(); });
    } catch {
      if (!disposed && mine === turn) notice.bad('방문 기록을 불러오지 못했어요. 메뉴를 다시 눌러 주세요.');
    }
  }
  async function loadPeople(length, mine, namesPromise) {
    await namesPromise;
    const found = await orNull(readPeople(length));
    if (disposed || mine !== turn) return;
    persons = found ?? [];
    personsState = found ? 'ready' : 'failed';
    draw();
    if (!found) notice.bad('최근 방문 목록을 불러오지 못했어요. 통계 숫자는 그대로 볼 수 있어요.');
  }
  // 온 사람들, 최근에 온 순서. 방문자와 봇은 함수가, 계정은 마지막으로 연 줄이 알려 준다. 한 번에 천 줄까지 읽혀서 남으면 이어 읽는다.
  async function readPeople(length) {
    const every = async audience => { const all = []; for (let from = 0, rows; !rows || rows.length === 1000; from += 1000) all.push(...rows = await read(blog.rpc('visit_list', {p_days:length, p_audience:audience}).range(from, from + 999))); return all.map(row => ({...row, audience})); };
    const [visitors, bots, ...logins] = await Promise.all([every('visitor'), every('bot'), ...accounts.map(({login_id}) => read(visits().eq('account_id', login_id).limit(1)))]);
    return [...visitors, ...bots, ...logins.flat().filter(row => daysSince(row.visited_at) <= length).map(row => ({...row, last_visit_at:row.visited_at}))].sort((a, b) => b.last_visit_at.localeCompare(a.last_visit_at));
  }

  function show(title, nodes) {
    const box = popup({title, onClose:() => box.element.remove()});
    box.body.append(...nodes);
    box.open();
  }

  // 상자 하나. choices: [{name, unit, rows:[줄을 만드는 함수]}]
  function panel(choices) {
    const box = card(null, {className:'visit-panel'}), unit = el('span', null, 'visit-unit'), rows = el('div', null, 'visit-rows'), more = button('모두 보기', {small:true, className:'visit-all'});
    let now;
    const choose = value => {
      now = choices[value];
      unit.textContent = now.unit;
      rows.replaceChildren(...now.rows.length ? now.rows.slice(0, shownRows).map(make => make()) : [empty('아직 기록이 없어요.')]);
      more.hidden = now.rows.length <= shownRows;
    };
    more.addEventListener('click', () => showAll(now));
    const top = el('div', null, 'visit-head');
    top.append(choices.length > 1 ? chips(choices.map(({name}, value) => ({value:String(value), label:name})), {selected:'0', label:choices[0].name, onChange:value => choose(Number(value))}).element : el('h2', choices[0].name), unit);
    box.append(top, rows, more);
    choose(0);
    return box;
  }
  // 줄이 많으면 열 줄씩 넘겨 본다.
  function showAll({name, rows}) {
    const list = el('div', null, 'visit-rows'), last = Math.ceil(rows.length / listPageSize);
    let at = 0;
    const pager = createListPager(list, '목록 페이지', step => { at += step; drawRows(); });
    const drawRows = () => { list.replaceChildren(...rows.slice(at * listPageSize, (at + 1) * listPageSize).map(make => make())); pager.update(at, at + 1 < last, last); };
    drawRows();
    show(name, [list, pager.element]);
  }
  // 이름이 같은 줄을 더해 많은 순서로. from: 함수가 준 묶음의 이름
  function ranking(name, from, nameOf, {unit = '요청', by = 'requests', text = value => value, only = () => true, onClick} = {}) {
    const rows = stack(shown().map(audience => reports[audience][from].filter(only)), nameOf, by), now = shown();
    return {name, unit, rows:rows.map(row => () => line(text(row.name), count(row.value), {share:row.value / rows[0].value, parts:row.parts, shown:now, ...onClick && {onClick:() => onClick(row.name)}}))};
  }

  function draw() {
    const now = shown(), pages = only => ({text:nameOf, onClick:openPage, only:row => only(row.path)}), inside = path => isWorkspace(path, screens);
    who.replaceChildren(...tab === 'account' && accounts.length > 1 ? [accountPick()] : []);
    const publicPages = ranking('블로그', 'pages', row => row.path, pages(path => !inside(path))), workPages = ranking('작업공간', 'pages', row => row.path, pages(inside));
    const two = el('div', null, 'visit-two'), three = el('div', null, 'visit-three');
    two.append(panel(tab === 'account' ? [workPages, publicPages] : [publicPages, workPages]), panel([ranking('유입 경로', 'sources', row => sourceName(row.host), {unit:'방문', by:'visits'})]));
    three.append(panel([ranking('도시', 'places', placeName)]),
      panel([ranking('기기', 'agents', row => deviceName(row.user_agent) || '알 수 없음'), ranking('브라우저', 'agents', row => browserName(row.user_agent) || '알 수 없음'), ranking('시간대', 'hours', row => `${row.hour}시`)]),
      panel([ranking('클릭', 'clicks', row => clickName(row.name), {unit:'횟수', by:'count'}), ranking('검색어', 'searches', row => row.name, {unit:'횟수', by:'count'})]));
    const recent = persons.filter(({audience}) => now.includes(audience));
    const recentRows = personsState === 'loading' ? [() => line('불러오는 중…', '')]
      : personsState === 'failed' ? [() => line('최근 방문 목록을 불러오지 못했어요.', '')]
      : recent.map(person => () => personLine(person));
    body.replaceChildren(figures(now), two, three, panel([{name:'최근 방문', unit:'', rows:recentRows}]));
  }

  // 숫자 칸과 그래프
  function figures(now) {
    const box = card(null, {className:'visit-figures'}), cells = el('div', null, 'visit-cells');
    cells.setAttribute('role', 'group');
    cells.setAttribute('aria-label', '보기');
    for (const key of ['all', ...audiences]) {
      const cell = el('button', null, 'visit-cell'), title = el('span', null, 'visit-cell-name'), total = reports[key]?.total;
      cell.type = 'button';
      cell.setAttribute('aria-pressed', String(tab === key));
      if (total) title.append(mark(key));
      title.append(names[key]);
      cell.append(title, el('strong', count(total ? total.requests : audiences.reduce((sum, audience) => sum + reports[audience].total.requests, 0))), el('small', total?.requests ? beside[key](total) : ''));
      cell.addEventListener('click', () => { tab = key; draw(); element.querySelector('.visit-cell[aria-pressed="true"]')?.focus({preventScroll:true}); });
      cells.append(cell);
    }
    box.append(cells, chart(reports.visitor.bars.map((bar, i) => ({label:barLabel(bar), parts:now.map(audience => reports[audience].bars[i].requests)})), now));
    return box;
  }
  function accountPick() {
    const select = pick([['', '모든 계정'], ...accounts.map(({login_id, name}) => [login_id, name])], {value:account ?? '', label:'계정'});
    select.addEventListener('change', () => { account = select.value || null; void load(); });
    return select;
  }

  const personName = person => person.audience === 'account' ? accountName(person.account_id) : person.audience === 'bot' ? botName(person.bot_name) : `방문자 ${person.visitor_number}`;
  const deviceOf = person => [deviceName(person.user_agent), browserName(person.user_agent)].filter(Boolean).join(' ');
  const openers = {visitor:person => openVisitor(person), bot:bot => openBot(bot), account:person => openAccount(person)};
  const personLine = person => line(personName(person), whenText(person.last_visit_at), {dot:person.audience, onClick:() => openers[person.audience](person),
    note:[person.audience !== 'account' && placeName(person), person.audience !== 'bot' && deviceOf(person), person.audience === 'visitor' && sourceName(person.referrer_host)].filter(Boolean).join(' · ')});

  const fields = 'id,visited_at,audience,is_view,view_id,visit_id,path,account_id,visitor_id,visitor_number,bot_name,referrer_host,user_agent,visible_seconds,scroll_percent';
  const visits = () => blog.from('page_visits').select(fields).eq('host', 'hojinlee.com').order('visited_at', {ascending:false}).order('id', {ascending:false});
  const readVisits = () => { const query = visits().in('audience', shown()).gte('visited_at', since); return tab === 'account' && account ? query.eq('account_id', account) : query; };
  const stay = ({is_view:view, visible_seconds:seconds, scroll_percent:scroll}) => !view ? '요청만' : seconds === null ? '' : `${durationText(seconds)} · ${scroll}%`;
  async function open(work) {
    notice.busy('불러오는 중…');
    try {
      const made = await work();
      if (disposed) return;
      notice.clear();
      show(...made);
    } catch {
      if (!disposed) notice.bad('기록을 불러오지 못했어요. 다시 눌러 주세요.');
    }
  }
  // 이 페이지: 화면이 뜬 횟수와 평균 시간, 스크롤, 그 아래 연 기록을 최근 것부터 50번
  const openPage = path => open(async () => {
    const rows = await read(readVisits().eq('path', path).limit(50)), found = shown().flatMap(audience => reports[audience].pages.filter(row => row.path === path));
    const sum = name => found.reduce((all, row) => all + row[name], 0), timed = found.filter(row => row.timed), scrolled = timed.reduce((all, row) => all + row.scroll * row.timed, 0);
    const facts = el('dl', null, 'visit-facts');
    for (const [name, value] of [['조회', count(sum('views'))], ['평균 시간', timed.length ? durationText(sum('seconds') / sum('timed')) : '-'], ['스크롤', timed.length ? `${Math.round(scrolled / sum('timed'))}%` : '-']]) { const cell = el('div'); cell.append(el('dt', name), el('dd', value)); facts.append(cell); }
    return [nameOf(path), [facts, ...rows.map(visit => line(personName(visit), stay(visit), {dot:visit.audience, note:whenText(visit.visited_at)}))]];
  });
  const pageLine = visit => line(nameOf(visit.path), stay(visit), {note:whenText(visit.visited_at)});
  const openBot = bot => open(async () => [botName(bot.bot_name), [el('p', bot.user_agent, 'visit-agent'), ...(await read(readVisits().eq('bot_name', bot.bot_name).limit(50))).map(pageLine)]]);
  const openAccount = person => open(async () => [accountName(person.account_id), (await read(readVisits().eq('account_id', person.account_id).limit(50))).map(pageLine)]);
  const openVisitor = person => open(async () => {
    const [rows, acts] = await Promise.all([read(visits().eq('audience', 'visitor').eq('visitor_id', person.visitor_id).limit(200)),
      read(blog.from('page_events').select('view_id,event,detail').eq('visitor_id', person.visitor_id).in('event', ['click', 'search']).order('id', {ascending:false}).limit(500))]);
    return [personName(person), [el('p', person.user_agent, 'visit-agent'), ...visitsOf(rows.reverse(), acts.reverse()).flatMap(visit => {
      const title = el('h3', whenText(visit.at), 'visit-title');
      title.append(' ', el('small', visit.source));
      return [title, ...visit.pages.flatMap(visited => [line(nameOf(visited.path), stay(visited), {note:clock(visited.visited_at)}),
        ...visited.acts.map(({event, detail}) => event === 'click' ? ['클릭', clickName(detail.name ?? detail.element)] : ['검색', detail.q]).filter(([, text]) => text).map(([name, text]) => { const row = line(text, name); row.classList.add('visit-act'); return row; })])];
    })]];
  });

  void load();
  return {element, dispose() { disposed = true; }};
}
