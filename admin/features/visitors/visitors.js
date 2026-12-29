// 통계: 누가 어디서 와서 무엇을 얼마나 읽었는지(방문자 탭), 봇이 무엇을 가져갔는지(봇 탭), 로그인한 계정이 작업공간을 어떻게 쓰는지(계정 탭).
// 원본은 한 표 blog.page_events이고 public/visit-events.js와 proxy.js가 보낸다. 셋으로 나누는 기준은 뷰 blog.page_visits, 숫자는 함수 visit_report·visit_list에 있다. hojinlee.com에서 연 것을 연 만큼 그대로 센다.
import {button, card, chips, el, empty, page, pageHead} from '../../design/ui.js';
import {writerName} from '../../design/badges.js';
import {createListPager, listPageSize, revealPageTop} from '../../design/list-pager.js';
import {createNotice} from '../../design/notice.js';
import {popup} from '../../design/popup.js';
import {barLabel, botName, browserName, bySource, clock, deviceName, durationText, hourBars, pageName, pageRows, placeName, sourceName, sumBy, visitsOf, whenText} from './visitors-logic.js';

const count = value => value.toLocaleString('ko-KR');
// 떠난 기록이 없으면 머문 시간을 모른다.
const average = ({seconds, timed}) => timed ? seconds / timed : null;
const averageText = row => row.timed ? durationText(average(row)) : '';
const scrollText = ({scroll}) => scroll === null ? '' : `${scroll}%`;
const people = name => ({name, value:row => row.people, text:count}), views = {name:'조회', value:row => row.views, text:count};
// 탭마다: 위의 숫자(누르면 막대가 그 숫자로 바뀐다), 줄을 세는 값, 페이지 표의 칸 [이름, 글자, 폭]
// 요청 = 페이지를 달라고 한 것 전부, 조회 = 그중 화면이 뜬 것
const tabs = {
  visitor:{name:'방문자', measures:[people('방문자'), views, {name:'평균 시간', value:average, text:value => value === null ? '-' : durationText(value)}], by:'views', text:count,
    pages:'페이지', columns:[['조회', row => count(row.views), 3], ['평균 시간', averageText, 4.6], ['스크롤', scrollText, 3.4]]},
  bot:{name:'봇', measures:[people('봇'), {name:'요청', value:row => row.requests, text:count}, views], by:'requests', text:count,
    pages:'요청한 주소', columns:[['요청', row => count(row.requests), 3], ['조회', row => count(row.views), 3]]},
  account:{name:'계정', measures:[{name:'사용 시간', value:row => row.seconds, text:durationText}, views], by:'seconds', text:durationText,
    pages:'화면', columns:[['조회', row => count(row.views), 3], ['사용 시간', row => row.timed ? durationText(row.seconds) : '', 4.6], ['스크롤', scrollText, 3.4]]},
};
const shownRows = 8;

// 이름, 값, 그 아래 가는 막대. note는 이름 아래 작은 글, onClick이 있으면 누르는 줄
function line(name, values, {share, note, onClick} = {}) {
  const row = el(onClick ? 'button' : 'div', null, 'visit-row'), main = el('span', name);
  if (onClick) { row.type = 'button'; row.addEventListener('click', onClick); }
  if (note) main.append(el('small', note));
  row.append(main, ...values.map(value => el('span', value, 'visit-value')));
  if (share !== undefined) { const bar = el('span', null, 'visit-share'); bar.style.width = share * 100 + '%'; row.append(bar); }
  return row;
}
const amounts = (rows, text = count) => rows.map(({name, value}) => line(name, [text(value)], {share:value / rows[0].value}));
const sourceRows = rows => amounts(bySource(rows).map(({name, count:value}) => ({name, value})));

// 막대. bars: [{label, value}]. 고른 막대의 숫자는 위에 글로 보인다.
function chart(bars, text, first = bars.length - 1) {
  const element = el('div'), picked = el('p', null, 'visit-picked'), row = el('div', null, 'visit-bars'), ends = el('div', null, 'visit-ends');
  picked.setAttribute('role', 'status');
  const top = Math.max(1, ...bars.map(({value}) => value ?? 0)), textOf = ({label, value}) => `${label} · ${text(value)}`;
  const nodes = bars.map(bar => {
    const node = el('button', null, 'visit-bar'), fill = el('span');
    node.type = 'button';
    node.setAttribute('aria-label', textOf(bar));
    fill.style.height = (bar.value ?? 0) / top * 100 + '%';
    node.append(fill);
    node.addEventListener('click', () => choose(bar));
    node.addEventListener('pointerenter', event => { if (event.pointerType === 'mouse') choose(bar); });
    return node;
  });
  function choose(bar) {
    picked.textContent = textOf(bar);
    nodes.forEach((node, i) => node.setAttribute('aria-pressed', String(bars[i] === bar)));
  }
  choose(bars[first]);
  row.append(...nodes);
  ends.append(el('span', bars[0].label), el('span', bars.length > 1 ? bars.at(-1).label : ''));
  element.append(picked, row, ends);
  return element;
}

// 위의 숫자들과 막대
function figures({total, bars}, measures) {
  const element = el('div'), names = el('div', null, 'visit-numbers'), below = el('div');
  names.setAttribute('role', 'group');
  names.setAttribute('aria-label', '막대로 볼 숫자');
  const nodes = measures.map(measure => {
    const node = el('button', null, 'visit-number');
    node.type = 'button';
    node.append(el('span', measure.name), el('strong', measure.text(measure.value(total))));
    node.addEventListener('click', () => choose(measure));
    return node;
  });
  function choose(measure) {
    nodes.forEach((node, i) => node.setAttribute('aria-pressed', String(measures[i] === measure)));
    below.replaceChildren(chart(bars.map(bar => ({label:barLabel(bar), value:measure.value(bar)})), measure.text));
  }
  names.append(...nodes);
  choose(measures[0]);
  element.append(names, below);
  return element;
}

export function mountVisitors({client, label, features}) {
  const blog = client.schema('blog');
  const element = page(), notice = createNotice(element);
  let tab = 'visitor', days = 7, at = 0, turn = 0, disposed = false, accounts = null, account = null, since = null;
  const screens = features.map(({href, label:name}) => ({path:href, name}));
  const titles = new Map([['/admin/?view=new', '새 글'], ...screens.map(({path, name}) => [path, name])]);

  const top = card(), who = el('div'), body = el('div'), cards = el('div', null, 'visit-cards');
  const tabBar = chips(Object.entries(tabs).map(([value, {name}]) => ({value, label:name})),
    {selected:tab, label:'보기', tabs:true, onChange:value => { tab = value; at = 0; clear(); void load(); }});
  const range = chips([{value:'7', label:'7일'}, {value:'30', label:'30일'}, {value:'all', label:'전체'}],
    {selected:'7', label:'기간', onChange:value => { days = value === 'all' ? null : Number(value); at = 0; void load(); }});
  top.append(tabBar.element, range.element, who, body);
  const list = card(null, {className:'visit-wide'}), listTitle = el('h2', null, 'ui-card-title'), listRows = el('div', null, 'visit-people');
  const pager = createListPager(listRows, '목록 페이지', step => void turnPage(step));
  list.append(listTitle, listRows, pager.element);
  const clear = () => { who.replaceChildren(); body.replaceChildren(); cards.replaceChildren(); };
  element.append(pageHead(label).element, top, cards);

  const read = async request => {
    const {data, error} = await request;
    if (error) throw error;
    return data;
  };
  // 한 줄 더 읽어서 다음 쪽이 있는지 안다.
  const readList = index => tab === 'account' ? [] : read(blog.rpc('visit_list', {p_days:days, p_audience:tab}).range(index * listPageSize, (index + 1) * listPageSize));
  async function readNames() {
    if (accounts) return;
    const [drafts, files, logins] = await Promise.all([read(blog.from('drafts').select('id,title')), fetch('/home-manage/posts/', {cache:'no-store'}).then(response => response.ok ? response.json() : []),
      read(client.from('account').select('login_id,name,badge,kind').not('login_id', 'is', null).order('kind', {ascending:false}))]);
    for (const {slug, title} of files) titles.set(`/notes/${encodeURIComponent(slug)}/`, title);
    for (const {id, title} of drafts) titles.set(`/notes/published-${id}/`, title);
    accounts = logins;
    account = logins[0]?.login_id ?? null;
  }
  const nameOf = path => pageName(path, titles);

  async function load() {
    const mine = ++turn;
    notice.busy('불러오는 중…');
    try {
      await readNames();
      const [report, rows] = await Promise.all([read(blog.rpc('visit_report', {p_days:days, p_audience:tab, p_account_id:tab === 'account' ? account : null})), readList(0)]);
      if (disposed || mine !== turn) return;
      since = days === null ? null : `${report.bars[0].from_day}T00:00:00+09:00`;
      draw(report, rows);
      notice.clear();
    } catch {
      if (!disposed && mine === turn) notice.bad('방문 기록을 불러오지 못했어요. 메뉴를 다시 눌러 주세요.');
    }
  }
  async function turnPage(step) {
    const mine = ++turn, next = at + step;
    pager.setBusy(true);
    try {
      const rows = await readList(next);
      if (disposed || mine !== turn) return;
      at = next;
      drawList(rows);
      revealPageTop(list);
    } catch {
      if (!disposed && mine === turn) notice.bad('목록을 불러오지 못했어요. 다시 눌러 주세요.');
    } finally { pager.setBusy(false); }
  }

  function show(title, nodes) {
    const box = popup({title, onClose:() => box.element.remove()});
    box.body.append(...nodes);
    box.open();
  }
  // 앞의 몇 줄만 보이고 나머지는 팝업으로 본다.
  function some(title, rows, make) {
    const nodes = rows.slice(0, shownRows).map(make);
    if (rows.length > shownRows) nodes.push(button(`모두 보기 ${count(rows.length)}`, {small:true, className:'visit-all', onClick:() => show(title, rows.map(make))}));
    return nodes;
  }
  const block = (title, nodes) => { const box = card(title); box.append(...nodes); return box; };
  // 고르는 것이 여럿인 카드. choices: [[이름, 줄들]]
  function choice(name, choices) {
    const box = card(), rows = el('div'), filled = choices.filter(([, nodes]) => nodes.length);
    if (!filled.length) return null;
    const draw = value => rows.replaceChildren(...filled[value][1]);
    box.append(chips(filled.map(([label], value) => ({value:String(value), label})), {selected:'0', label:name, onChange:value => draw(Number(value))}).element, rows);
    draw(0);
    return box;
  }

  function draw(report, rows) {
    const now = tabs[tab];
    who.replaceChildren(...tab === 'account' && accounts.length > 1 ? [accountChips()] : []);
    if (!report.total.requests) {
      body.replaceChildren(empty('아직 기록이 없어요.'));
      cards.replaceChildren();
      return;
    }
    body.replaceChildren(figures(report, now.measures));
    // 떠난 기록이 아직 없으면 사용 시간 대신 조회로 센다.
    const by = report.total[now.by] > 0 ? now.by : 'views', text = by === now.by ? now.text : count;
    const counted = (label, data, name) => [label, some(label, sumBy(data, name, by), (row, _, all) => line(row.name, [text(row.value)], {share:row.value / all[0].value}))];
    const pages = pageRows(report.pages, by, tab === 'account' && accounts.find(({login_id}) => login_id === account)?.kind === 'person' ? screens : []), most = pages[0][by] || 1;
    const table = card(now.pages, {className:'visit-wide visit-table'}), head = el('div', null, 'visit-head');
    table.style.setProperty('--visit-columns', now.columns.map(([, , width]) => width + 'rem').join(' '));
    head.append(el('span'), ...now.columns.map(([name]) => el('span', name)));
    table.append(head, ...some(now.pages, pages, row => line(nameOf(row.path), now.columns.map(([, value]) => value(row)),
      {share:row[by] / most, ...row.requests && {onClick:() => void openPage(row)}})));
    const hours = hourBars(report.hours, by), peak = hours.reduce((best, hour, i) => hour.value > hours[best].value ? i : best, 0);
    const linkText = ({name, href}) => { const to = href && !href.startsWith('https://hojinlee.com/') ? href.replace(/^https?:\/\//, '') : ''; return {note:to}; };
    drawList(rows);
    cards.replaceChildren(...[
      ...tab === 'bot' ? [list] : [],
      table,
      report.sources.length && tab !== 'account' ? block('유입 경로', sourceRows(report.sources)) : null,
      choice('누른 것과 찾은 것', [
        ['클릭', some('클릭', report.clicks, (row, _, all) => line(row.name, [count(row.count)], {share:row.count / all[0].count, ...linkText(row)}))],
        ['검색어', some('검색어', report.searches, (row, _, all) => line(row.name, [count(row.count)], {share:row.count / all[0].count}))]]),
      block('시간대', [chart(hours, text, peak)]),
      choice('접속 환경', [counted('기기', report.agents, ({user_agent}) => deviceName(user_agent) || '알 수 없음'), counted('브라우저', report.agents, ({user_agent}) => browserName(user_agent) || '알 수 없음'), counted('도시', report.places, placeName)]),
      ...tab === 'visitor' ? [list] : [],
    ].filter(Boolean));
  }
  function accountChips() {
    const {element:bar} = chips(accounts.map(({login_id, name}) => ({value:login_id, label:name})), {selected:account, label:'계정', onChange:value => { account = value; void load(); }});
    [...bar.children].forEach((node, i) => node.replaceChildren(writerName(accounts[i].name, accounts[i].badge)));
    return bar;
  }
  const visitorName = ({visitor_number:number}) => `방문자 ${number}`;
  function drawList(rows) {
    listTitle.textContent = tabs[tab].name;
    listRows.replaceChildren(...rows.slice(0, listPageSize).map(row => tab === 'bot'
      ? line(botName(row.bot_name), [`요청 ${count(row.requests)}`], {note:[placeName(row), whenText(row.last_visit_at)].join(' · '), onClick:() => void openBot(row)})
      : line(visitorName(row) + (row.visits > 1 ? ` · ${row.visits}번째` : ''), [whenText(row.last_visit_at)],
        {note:[placeName(row), deviceName(row.user_agent), browserName(row.user_agent), sourceName(row.referrer_host)].filter(Boolean).join(' · '), onClick:() => void openPerson(row)})));
    pager.update(at, rows.length > listPageSize);
  }

  const fields = 'id,visited_at,is_view,view_id,visit_id,path,visitor_number,bot_name,referrer_host,user_agent,visible_seconds,scroll_percent';
  const readVisits = () => { const query = blog.from('page_visits').select(fields).eq('audience', tab).eq('host', 'hojinlee.com').order('visited_at', {ascending:false}).order('id', {ascending:false}); return since ? query.gte('visited_at', since) : query; };
  const stay = ({is_view:view, visible_seconds:seconds, scroll_percent:scroll}) => !view ? '요청' : seconds === null ? '' : `${durationText(seconds)} · ${scroll}%`;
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
  // 이 페이지를 연 기록, 최근 것부터 50번
  const openPage = row => open(async () => {
    const query = readVisits().eq('path', row.path).limit(50), rows = await read(tab === 'account' ? query.eq('account_id', account) : query);
    const name = visit => tab === 'visitor' ? visitorName(visit) : tab === 'bot' ? botName(visit.bot_name) : [deviceName(visit.user_agent), browserName(visit.user_agent)].filter(Boolean).join(' · ');
    return [nameOf(row.path), [...tab === 'visitor' && row.sources.length ? [el('h3', '유입 경로', 'visit-title'), ...sourceRows(row.sources), el('h3', '방문자', 'visit-title')] : [],
      ...rows.map(visit => line(whenText(visit.visited_at), [stay(visit)], {note:name(visit)}))]];
  });
  const openBot = bot => open(async () => {
    const rows = await read(readVisits().eq('bot_name', bot.bot_name).limit(50));
    return [botName(bot.bot_name), [el('p', bot.user_agent, 'visit-agent'), ...rows.map(visit => line(nameOf(visit.path), [stay(visit)], {note:whenText(visit.visited_at)}))]];
  });
  const openPerson = person => open(async () => {
    const [rows, acts] = await Promise.all([
      read(blog.from('page_visits').select(fields).eq('audience', 'visitor').eq('visitor_id', person.visitor_id).eq('host', 'hojinlee.com').order('visited_at', {ascending:false}).order('id', {ascending:false}).limit(200)),
      read(blog.from('page_events').select('view_id,event,detail').eq('visitor_id', person.visitor_id).in('event', ['click', 'search']).order('id', {ascending:false}).limit(500))]);
    return [visitorName(person), [el('p', person.user_agent, 'visit-agent'), ...visitsOf(rows.reverse(), acts.reverse()).flatMap(visit => {
      const head = el('h3', whenText(visit.at), 'visit-title');
      head.append(' ', el('small', visit.source));
      return [head, ...visit.pages.flatMap(visited => [line(nameOf(visited.path), [stay(visited)], {note:clock(visited.visited_at)}),
        ...visited.acts.map(({event, detail}) => event === 'click' ? ['클릭', detail.name ?? detail.element] : ['검색', detail.q]).filter(([, text]) => text).map(([name, text]) => { const row = line(text, [name]); row.classList.add('visit-act'); return row; })])];
    })]];
  });

  void load();
  return {element, dispose() { disposed = true; }};
}
