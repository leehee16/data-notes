// 방문자: 공개 사이트에 누가, 어디서 와서, 무엇을 읽었는지. 기록은 app/visit/route.js가 blog.page_views에 적고, 숫자는 DB 함수 blog.visitor_report가 센다.
import {card, chips, el, empty, page, pageHead} from '../../design/ui.js';
import {createListPager, listPageSize, revealPageTop} from '../../design/list-pager.js';
import {createNotice} from '../../design/notice.js';
import {popup} from '../../design/popup.js';
import {barLabel, bySource, clock, pageName, sourceName, visitsOf, whenText} from './visitors-logic.js';

const count = value => value.toLocaleString('ko-KR');

function numbers({visitors, views}) {
  const element = el('dl', null, 'visit-numbers');
  for (const [name, value] of [['방문자', visitors], ['조회', views]]) {
    const pair = el('div');
    pair.append(el('dt', name), el('dd', count(value)));
    element.append(pair);
  }
  return element;
}

// 이름, 숫자, 그 아래 가는 막대. onClick이 있으면 누르는 줄
function amount(name, value, top, onClick) {
  const row = el(onClick ? 'button' : 'div', null, 'visit-row'), bar = el('span', null, 'visit-share');
  if (onClick) { row.type = 'button'; row.addEventListener('click', onClick); }
  bar.style.width = value / top * 100 + '%';
  row.append(el('span', name), el('span', count(value)), bar);
  return row;
}
const sourceRows = rows => bySource(rows).map(({name, count:value}, _, all) => amount(name, value, all[0].count));

// 막대: 방문자 수. 고른 막대의 숫자는 위에 글로 보인다.
function chart(bars) {
  const element = el('div'), picked = el('p', null, 'visit-picked'), row = el('div', null, 'visit-bars'), ends = el('div', null, 'visit-ends');
  picked.setAttribute('role', 'status');
  const top = Math.max(1, ...bars.map(bar => bar.visitors));
  const textOf = bar => `${barLabel(bar)} · 방문자 ${count(bar.visitors)} · 조회 ${count(bar.views)}`;
  const nodes = bars.map(bar => {
    const node = el('button', null, 'visit-bar'), fill = el('span');
    node.type = 'button';
    node.setAttribute('aria-label', textOf(bar));
    fill.style.height = bar.visitors / top * 100 + '%';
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

export function mountVisitors({client, label}) {
  const blog = client.schema('blog');
  const element = page(), notice = createNotice(element);
  let days = 7, at = 0, turn = 0, disposed = false;
  const titles = new Map();

  const top = card(), figures = el('div');
  const range = chips([{value:'7', label:'7일'}, {value:'30', label:'30일'}, {value:'all', label:'전체'}],
    {selected:'7', label:'기간', onChange:value => { days = value === 'all' ? null : Number(value); at = 0; void load(); }});
  top.append(range.element, figures);
  const posts = card('글'), sources = card('들어온 곳'), people = card('방문자');
  const postRows = el('div'), sourceBox = el('div'), personRows = el('div', null, 'visit-people');
  const pager = createListPager(personRows, '방문자 페이지', step => void turnPage(step));
  posts.append(postRows);
  sources.append(sourceBox);
  people.append(personRows, pager.element);
  for (const box of [posts, sources, people]) box.hidden = true;
  element.append(pageHead(label).element, top, posts, sources, people);

  const read = async request => {
    const {data, error} = await request;
    if (error) throw error;
    return data;
  };
  // 한 줄 더 읽어서 다음 쪽이 있는지 안다.
  const readPeople = index => read(blog.rpc('visitor_list', {p_days:days}).range(index * listPageSize, (index + 1) * listPageSize));
  async function readTitles() {
    const [drafts, files] = await Promise.all([read(blog.from('drafts').select('id,title')), fetch('/home-manage/posts/', {cache:'no-store'}).then(response => response.ok ? response.json() : [])]);
    for (const {slug, title} of files) titles.set(`/notes/${encodeURIComponent(slug)}/`, title);
    for (const {id, title} of drafts) titles.set(`/notes/published-${id}/`, title);
  }

  async function load() {
    const mine = ++turn;
    notice.busy('불러오는 중…');
    try {
      const [report, rows] = await Promise.all([read(blog.rpc('visitor_report', {p_days:days})), readPeople(0), titles.size || readTitles()]);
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
      if (!disposed && mine === turn) notice.bad('방문자를 불러오지 못했어요. 다시 눌러 주세요.');
    } finally { pager.setBusy(false); }
  }

  function drawReport(report) {
    const any = report.views > 0;
    for (const box of [sources, people]) box.hidden = !any;
    posts.hidden = !report.posts.length;
    figures.replaceChildren(...any ? [numbers(report), chart(report.bars)] : [empty('아직 방문 기록이 없어요.')]);
    postRows.replaceChildren(...report.posts.map(post => amount(pageName(post.path, titles), post.views, report.posts[0].views, () => openPost(post))));
    sourceBox.replaceChildren(...sourceRows(report.sources));
  }
  function drawPeople(rows) {
    personRows.replaceChildren(...rows.slice(0, listPageSize).map(person => {
      const row = el('button', null, 'visit-row'), main = el('span'), name = el('span', `방문자 ${person.visitor_number}`);
      row.type = 'button';
      main.append(name);
      if (person.visits > 1) main.append(' ', el('span', `${person.visits}번째`, 'ui-tag'));
      main.append(el('small', `${sourceName(person.referrer_host)} · 글 ${person.posts}편`));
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
  const openPost = post => show(pageName(post.path, titles), [numbers(post), el('h3', '들어온 곳', 'visit-title'), ...sourceRows(post.sources)]);
  async function openPerson(person) {
    notice.busy('불러오는 중…');
    try {
      const rows = await read(blog.from('page_view_details').select('id,viewed_at,visit_id,path,referrer_host,counted')
        .eq('visitor_id', person.visitor_id).order('viewed_at', {ascending:false}).order('id', {ascending:false}));
      if (disposed) return;
      notice.clear();
      show(`방문자 ${person.visitor_number}`, visitsOf(rows.reverse()).flatMap(visit => {
        const head = el('h3', whenText(visit.at), 'visit-title');
        head.append(' ', el('small', visit.source));
        return [head, ...visit.pages.map(({path, at:time}) => {
          const row = el('div', null, 'visit-row');
          row.append(el('span', pageName(path, titles)), el('small', clock(time)));
          return row;
        })];
      }));
    } catch {
      if (!disposed) notice.bad('방문 기록을 불러오지 못했어요. 다시 눌러 주세요.');
    }
  }

  void load();
  return {element, dispose() { disposed = true; }};
}
