// 통계: 공개 사이트에 누가, 어디서 와서, 무엇을 읽었는지(방문자 탭, 봇은 봇 탭)와 내가 작업공간의 어느 화면을 얼마나 여는지(작업공간 탭).
// 기록은 한 표 blog.page_events에 있고 public/visit-events.js가 보낸다. 숫자는 DB 함수 visit_report·visit_list·workspace_views가 뷰 blog.page_view_details에서 연 만큼 그대로 센다. 빼는 것은 미리보기 주소에서 연 것뿐이다.
import {card, chips, el, empty, page, pageHead} from '../../design/ui.js';
import {createListPager, listPageSize, revealPageTop} from '../../design/list-pager.js';
import {createNotice} from '../../design/notice.js';
import {popup} from '../../design/popup.js';
import {barLabel, botName, bySource, clock, countryName, deviceName, pageName, screenRows, sourceName, visitsOf, whenText} from './visitors-logic.js';

const count = value => value.toLocaleString('ko-KR');

// pairs: [[이름, 숫자]]
function numbers(pairs) {
  const element = el('dl', null, 'visit-numbers');
  for (const [name, value] of pairs) {
    const pair = el('div');
    pair.append(el('dt', name), el('dd', count(value)));
    element.append(pair);
  }
  return element;
}
const visitorNumbers = (kind, {visitors, views}) => numbers([[kind, visitors], ['조회', views]]);

// 이름, 숫자, 그 아래 가는 막대. note는 이름 아래 작은 글, onClick이 있으면 누르는 줄
function amount(name, value, top, {note, onClick} = {}) {
  const row = el(onClick ? 'button' : 'div', null, 'visit-row'), bar = el('span', null, 'visit-share'), main = el('span', name);
  if (onClick) { row.type = 'button'; row.addEventListener('click', onClick); }
  if (note) main.append(el('small', note));
  bar.style.width = value / top * 100 + '%';
  row.append(main, el('span', count(value)), bar);
  return row;
}
const sourceRows = rows => bySource(rows).map(({name, count:value}, _, all) => amount(name, value, all[0].count));

// 막대: valueOf의 크기만큼. 고른 막대의 숫자는 위에 글로 보인다.
function chart(bars, valueOf, detail) {
  const element = el('div'), picked = el('p', null, 'visit-picked'), row = el('div', null, 'visit-bars'), ends = el('div', null, 'visit-ends');
  picked.setAttribute('role', 'status');
  const top = Math.max(1, ...bars.map(valueOf));
  const textOf = bar => `${barLabel(bar)} · ${detail(bar)}`;
  const nodes = bars.map(bar => {
    const node = el('button', null, 'visit-bar'), fill = el('span');
    node.type = 'button';
    node.setAttribute('aria-label', textOf(bar));
    fill.style.height = valueOf(bar) / top * 100 + '%';
    node.append(fill);
    node.addEventListener('click', () => pick(bar));
    node.addEventListener('pointerenter', event => { if (event.pointerType === 'mouse') pick(bar); });
    return node;
  });
  function pick(bar) {
    picked.textContent = textOf(bar);
    nodes.forEach((node, i) => node.setAttribute('aria-pressed', String(bars[i] === bar)));
  }
  pick(bars.at(-1));
  row.append(...nodes);
  ends.append(el('span', barLabel(bars[0])), el('span', bars.length > 1 ? barLabel(bars.at(-1)) : ''));
  element.append(picked, row, ends);
  return element;
}

export function mountVisitors({client, label, features}) {
  const blog = client.schema('blog');
  const element = page(), notice = createNotice(element);
  let tab = 'visitors', days = 7, at = 0, turn = 0, disposed = false;
  const titles = new Map();

  const top = card(), figures = el('div');
  const tabs = chips([{value:'visitors', label:'방문자'}, {value:'bots', label:'봇'}, {value:'workspace', label:'작업공간'}],
    {selected:tab, label:'보기', tabs:true, onChange:value => { tab = value; at = 0; hideAll(); void load(); }});
  const range = chips([{value:'7', label:'7일'}, {value:'30', label:'30일'}, {value:'all', label:'전체'}],
    {selected:'7', label:'기간', onChange:value => { days = value === 'all' ? null : Number(value); at = 0; void load(); }});
  top.append(tabs.element, range.element, figures);
  const posts = card('글'), sources = card('들어온 곳'), people = card(), screens = card('화면');
  const kind = () => tab === 'bots' ? '봇' : '방문자', peopleTitle = el('h2', null, 'ui-card-title');
  const postRows = el('div'), sourceBox = el('div'), personRows = el('div', null, 'visit-people'), screenBox = el('div');
  const pager = createListPager(personRows, '방문 목록 페이지', step => void turnPage(step));
  posts.append(postRows);
  sources.append(sourceBox);
  people.append(peopleTitle, personRows, pager.element);
  screens.append(screenBox);
  const hideAll = () => { figures.replaceChildren(); for (const box of [posts, sources, people, screens]) box.hidden = true; };
  hideAll();
  element.append(pageHead(label).element, top, posts, sources, people, screens);

  const read = async request => {
    const {data, error} = await request;
    if (error) throw error;
    return data;
  };
  // 한 줄 더 읽어서 다음 쪽이 있는지 안다.
  const readPeople = index => read(blog.rpc('visit_list', {p_days:days, p_bot:tab === 'bots'}).range(index * listPageSize, (index + 1) * listPageSize));
  async function readTitles() {
    const [drafts, files] = await Promise.all([read(blog.from('drafts').select('id,title')), fetch('/home-manage/posts/', {cache:'no-store'}).then(response => response.ok ? response.json() : [])]);
    for (const {slug, title} of files) titles.set(`/notes/${encodeURIComponent(slug)}/`, title);
    for (const {id, title} of drafts) titles.set(`/notes/published-${id}/`, title);
  }

  async function load() {
    const mine = ++turn;
    notice.busy('불러오는 중…');
    try {
      if (tab === 'workspace') {
        const report = await read(blog.rpc('workspace_views', {p_days:days}));
        if (disposed || mine !== turn) return;
        drawWorkspace(report);
        notice.clear();
        return;
      }
      const [report, rows] = await Promise.all([read(blog.rpc('visit_report', {p_days:days, p_bot:tab === 'bots'})), readPeople(0), titles.size || readTitles()]);
      if (disposed || mine !== turn) return;
      drawReport(report);
      drawPeople(rows);
      notice.clear();
    } catch {
      if (!disposed && mine === turn) notice.bad('방문 기록을 불러오지 못했어요. 메뉴를 다시 눌러 주세요.');
    }
  }
  async function turnPage(step) {
    const mine = ++turn, next = at + step;
    pager.setBusy(true);
    try {
      const rows = await readPeople(next);
      if (disposed || mine !== turn) return;
      at = next;
      drawPeople(rows);
      revealPageTop(people);
    } catch {
      if (!disposed && mine === turn) notice.bad('목록을 불러오지 못했어요. 다시 눌러 주세요.');
    } finally { pager.setBusy(false); }
  }

  function drawReport(report) {
    const any = report.views > 0;
    for (const box of [sources, people]) box.hidden = !any;
    posts.hidden = !report.posts.length;
    figures.replaceChildren(...any ? [visitorNumbers(kind(), report), chart(report.bars, bar => bar.visitors, bar => `${kind()} ${count(bar.visitors)} · 조회 ${count(bar.views)}`)] : [empty('아직 방문 기록이 없어요.')]);
    postRows.replaceChildren(...report.posts.map(post => amount(pageName(post.path, titles), post.views, report.posts[0].views, {onClick:() => openPost(post)})));
    sourceBox.replaceChildren(...sourceRows(report.sources));
  }
  function drawWorkspace(report) {
    const any = report.views > 0;
    screens.hidden = !any;
    figures.replaceChildren(...any ? [numbers([['연 횟수', report.views]]), chart(report.bars, bar => bar.views, bar => `${count(bar.views)}번`)] : [empty('아직 연 기록이 없어요.')]);
    const rows = screenRows(report.screens, features);
    screenBox.replaceChildren(...rows.map(screen => amount(screen.name, screen.views, rows[0].views || 1,
      screen.views ? {note:whenText(screen.last), onClick:() => void openScreen(screen)} : {})));
  }
  const personName = person => person.is_bot ? botName(person.user_agent) : `방문자 ${person.visitor_number}`;
  function drawPeople(rows) {
    peopleTitle.textContent = kind();
    personRows.replaceChildren(...rows.slice(0, listPageSize).map(person => {
      const row = el('button', null, 'visit-row'), main = el('span'), name = el('span', personName(person));
      row.type = 'button';
      main.append(name);
      if (person.visits > 1) main.append(' ', el('span', `${person.visits}번째`, 'ui-tag'));
      main.append(el('small', [countryName(person.country), deviceName(person.user_agent), sourceName(person.referrer_host), `글 ${person.posts}편`].filter(Boolean).join(' · ')));
      row.append(main, el('small', whenText(person.last_visit_at)));
      row.addEventListener('click', () => void openPerson(person));
      return row;
    }));
    pager.update(at, rows.length > listPageSize);
  }

  function show(title, nodes) {
    const box = popup({title, onClose:() => box.element.remove()});
    box.body.append(...nodes);
    box.open();
  }
  const openPost = post => show(pageName(post.path, titles), [visitorNumbers(kind(), post), el('h3', '들어온 곳', 'visit-title'), ...sourceRows(post.sources)]);
  // 이 화면을 연 때, 최근 것부터 50번. 숫자(workspace_views)처럼 미리보기 주소에서 연 것은 뺀다.
  async function openScreen(screen) {
    notice.busy('불러오는 중…');
    try {
      const rows = await read(blog.from('page_view_details').select('id,viewed_at').eq('path', screen.path).eq('host', 'hojinlee.com').not('user_id', 'is', null)
        .order('viewed_at', {ascending:false}).limit(50));
      if (disposed) return;
      notice.clear();
      show(screen.name, rows.map(row => {
        const line = el('div', null, 'visit-row');
        line.append(el('span', whenText(row.viewed_at)));
        return line;
      }));
    } catch {
      if (!disposed) notice.bad('연 기록을 불러오지 못했어요. 다시 눌러 주세요.');
    }
  }
  async function openPerson(person) {
    notice.busy('불러오는 중…');
    try {
      const rows = await read(blog.from('page_view_details').select('id,viewed_at,visit_id,path,referrer_host')
        .eq('visitor_id', person.visitor_id).eq('host', 'hojinlee.com').order('viewed_at', {ascending:false}).order('id', {ascending:false}));
      if (disposed) return;
      notice.clear();
      show(personName(person), [el('p', person.user_agent, 'visit-agent'), ...visitsOf(rows.reverse()).flatMap(visit => {
        const head = el('h3', whenText(visit.at), 'visit-title');
        head.append(' ', el('small', visit.source));
        return [head, ...visit.pages.map(({path, at:time}) => {
          const row = el('div', null, 'visit-row');
          row.append(el('span', pageName(path, titles)), el('small', clock(time)));
          return row;
        })];
      })]);
    } catch {
      if (!disposed) notice.bad('방문 기록을 불러오지 못했어요. 다시 눌러 주세요.');
    }
  }

  void load();
  return {element, dispose() { disposed = true; }};
}
