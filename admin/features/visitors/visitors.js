// 통계: 방문자가 어디서 와서 무엇을 읽었는지, 봇이 무엇을 가져갔는지, 로그인한 계정이 작업공간을 어떻게 쓰는지.
// '전체'는 셋을 색으로 나눠 한 화면에 쌓고, 나머지 탭은 하나만 본다. 어느 탭이든 숫자와 막대 하나, 그 아래 똑같이 생긴 상자(이름과 숫자 하나씩 다섯 줄)이고 나머지는 팝업에 있다.
// 원본은 한 표 blog.page_events이고 public/visit-events.js와 proxy.js가 보낸다. 셋으로 나누는 기준은 뷰 blog.page_visits, 숫자는 함수 visit_report·visit_list에 있다. hojinlee.com에서 연 것을 연 만큼 그대로 센다.
import {button, card, chips, el, empty, page, pageHead, pick} from '../../design/ui.js';
import {createListPager, listPageSize} from '../../design/list-pager.js';
import {createNotice} from '../../design/notice.js';
import {popup} from '../../design/popup.js';
import {audiences, barLabel, botName, browserName, clickName, clock, daysSince, deviceName, durationText, hourBars, pageName, placeName, sourceName, stack, visitsOf, whenText} from './visitors-logic.js';

const count = value => value.toLocaleString('ko-KR');
// 떠난 기록이 없으면 머문 시간을 모른다.
const average = ({seconds, timed}) => timed ? seconds / timed : null;
const timeText = value => value === null ? '-' : durationText(value);
const scrollText = ({scroll}) => scroll === null ? '' : `${scroll}%`;
const names = {visitor:'방문자', bot:'봇', account:'계정'};
const dot = audience => { const mark = el('i', null, 'visit-dot'); mark.dataset.audience = audience; return mark; };
// 탭마다: by·unit·text(상자의 줄이 세는 값), measures(위의 숫자. 누르면 막대가 그 숫자로 바뀐다), columns(페이지 '모두 보기'의 칸)
// 요청 = 페이지를 달라고 한 것 전부, 조회 = 그중 화면이 뜬 것. 셋을 함께 셀 때는 요청으로 센다.
const views = {name:'조회', value:row => row.views, text:count}, people = name => ({name, value:row => row.people, text:count});
const tabs = {
  all:{name:'전체', by:'requests', unit:'요청', text:count, pages:'페이지'},
  visitor:{name:names.visitor, by:'views', unit:'조회', text:count, pages:'페이지', measures:[people('방문자'), views, {name:'평균 시간', value:average, text:timeText}],
    columns:[['조회', row => count(row.views)], ['평균 시간', row => timeText(average(row))], ['스크롤', scrollText]]},
  bot:{name:names.bot, by:'requests', unit:'요청', text:count, pages:'주소', measures:[people('봇'), {name:'요청', value:row => row.requests, text:count}, views],
    columns:[['요청', row => count(row.requests)], ['조회', row => count(row.views)]]},
  account:{name:names.account, by:'seconds', unit:'사용 시간', text:durationText, pages:'화면', measures:[{name:'사용 시간', value:row => row.seconds, text:durationText}, views],
    columns:[['사용 시간', row => durationText(row.seconds)], ['조회', row => count(row.views)], ['스크롤', scrollText]]},
};
const shownRows = 5;

// 줄 하나: 색으로 채운 바탕, 이름(뒤에 작은 글), 숫자. onClick이 있으면 누르는 줄
function line(name, value, {share, parts = [], shown = [], note, mark, onClick} = {}) {
  const row = el(onClick ? 'button' : 'div', null, 'visit-row'), label = el('span', null, 'visit-name');
  if (onClick) { row.type = 'button'; row.addEventListener('click', onClick); }
  if (share) {
    const fill = el('span', null, 'visit-fill');
    fill.style.width = share * 88 + '%';
    fill.append(...segments(parts, shown));
    row.append(fill);
  }
  if (mark) label.append(dot(mark));
  label.append(name);
  if (note) label.append(el('small', note));
  row.append(label, el('span', value, 'visit-value'));
  return row;
}
const segments = (parts, shown) => parts.map((part, i) => [part, shown[i]]).filter(([part]) => part > 0).map(([part, audience]) => {
  const node = el('i');
  node.dataset.audience = audience;
  node.style.flexGrow = part;
  return node;
});

// 막대. bars: [{label, parts}]. 한 주만 볼 때는 숫자와 날짜를 막대마다 적고, 많으면 양 끝만 적는다. 고른 막대의 내용은 막대 위에 뜬다.
function chart(bars, shown, text) {
  const element = el('div', null, 'visit-chart'), few = bars.length < 8, tip = el('p', null, 'visit-tip');
  tip.setAttribute('role', 'status');
  tip.hidden = true;
  const sum = ({parts}) => parts.reduce((all, part) => all + (part ?? 0), 0), top = Math.max(1, ...bars.map(sum));
  const textOf = bar => [bar.label, ...shown.length > 1 ? shown.map((audience, i) => [audience, bar.parts[i]]).filter(([, part]) => part).map(([audience, part]) => `${names[audience]} ${text(part)}`) : [text(bar.parts[0])]].join(' · ');
  const nodes = bars.map((bar, i) => {
    const node = el('button', null, 'visit-bar'), fill = el('span', null, 'visit-stack'), area = el('span', null, 'visit-area');
    node.type = 'button';
    node.setAttribute('aria-label', textOf(bar));
    fill.style.height = sum(bar) / top * (few ? 84 : 100) + '%'; // 적을 때는 막대 위에 숫자 자리를 남긴다
    fill.append(...segments(bar.parts, shown));
    if (few && sum(bar)) area.append(el('small', text(sum(bar))));
    area.append(fill);
    node.append(area, el('small', few || i === 0 || i === bars.length - 1 ? bar.label : ''));
    const show = () => { tip.textContent = textOf(bar); tip.hidden = false; tip.style.insetInlineStart = (i + .5) / bars.length * 100 + '%'; tip.style.translate = -(i + .5) / bars.length * 100 + '%'; };
    node.addEventListener('click', show);
    node.addEventListener('focus', show);
    node.addEventListener('pointerenter', event => { if (event.pointerType === 'mouse') show(); });
    return node;
  });
  element.addEventListener('pointerleave', event => { if (event.pointerType === 'mouse') tip.hidden = true; });
  element.addEventListener('focusout', () => { tip.hidden = true; });
  element.append(tip, ...nodes);
  element.dataset.few = few;
  return element;
}

export function mountVisitors({client, label, features}) {
  const blog = client.schema('blog');
  const element = page(), notice = createNotice(element);
  let tab = 'all', days = 7, turn = 0, disposed = false, accounts = null, account = null, first = null, since = null, span = 7, shown = audiences;
  const screens = features.map(({href, label:name}) => ({path:href, name}));
  const titles = new Map([['/admin/?view=new', '새 글'], ...screens.map(({path, name}) => [path, name])]);

  const top = el('div', null, 'visit-top'), who = el('span'), body = el('div', null, 'visit-body');
  const tabBar = chips(Object.entries(tabs).map(([value, {name}]) => ({value, label:name})),
    {selected:tab, label:'보기', tabs:true, onChange:value => { tab = value; body.replaceChildren(); void load(); }});
  for (const node of tabBar.element.children) if (names[node.dataset.value]) node.prepend(dot(node.dataset.value));
  const range = pick([['7', '7일'], ['30', '30일'], ['all', '전체 기간']], {value:'7', label:'기간'});
  range.addEventListener('change', () => { days = range.value === 'all' ? null : Number(range.value); void load(); });
  top.append(tabBar.element, who, range);
  element.append(pageHead(label).element, top, body);

  const read = async request => {
    const {data, error} = await request;
    if (error) throw error;
    return data;
  };
  async function readNames() {
    if (accounts) return;
    const [drafts, files, logins, [oldest]] = await Promise.all([read(blog.from('drafts').select('id,title')), fetch('/home-manage/posts/', {cache:'no-store'}).then(response => response.ok ? response.json() : []),
      read(client.from('account').select('login_id,name,badge,kind').not('login_id', 'is', null).order('kind', {ascending:false})), read(blog.from('page_events').select('received_at').order('id').limit(1))]);
    for (const {slug, title} of files) titles.set(`/notes/${encodeURIComponent(slug)}/`, title);
    for (const {id, title} of drafts) titles.set(`/notes/published-${id}/`, title);
    accounts = logins;
    account = logins[0]?.login_id ?? null;
    first = oldest?.received_at ?? new Date().toISOString();
  }
  const nameOf = path => pageName(path, titles);
  const accountName = id => accounts.find(({login_id}) => login_id === id)?.name ?? names.account;

  async function load() {
    const mine = ++turn;
    notice.busy('불러오는 중…');
    try {
      await readNames();
      const seen = tab === 'all' ? audiences : [tab], length = days ?? daysSince(first);
      const [reports, rows] = await Promise.all([
        Promise.all(seen.map(audience => read(blog.rpc('visit_report', {p_days:length, p_audience:audience, p_account_id:tab === 'account' ? account : null})))),
        readPeople(seen, length, 0, shownRows)]);
      if (disposed || mine !== turn) return;
      [shown, span, since] = [seen, length, `${reports[0].bars[0].from_day}T00:00:00+09:00`];
      draw(reports, rows);
      notice.clear();
    } catch {
      if (!disposed && mine === turn) notice.bad('방문 기록을 불러오지 못했어요. 메뉴를 다시 눌러 주세요.');
    }
  }
  // 온 사람들. 방문자와 봇은 함수가, 계정은 마지막으로 연 줄이 알려 준다. 함께 볼 때는 최근에 온 순서
  async function readPeople(seen, length, from, to) {
    if (tab === 'account') return [];
    const lists = await Promise.all(seen.map(audience => audience === 'account'
      ? Promise.all(accounts.map(({login_id}) => read(visits().eq('account_id', login_id).limit(1)))).then(found => found.flat().map(row => ({...row, last_visit_at:row.visited_at})).filter(row => daysSince(row.visited_at) <= length))
      : read(blog.rpc('visit_list', {p_days:length, p_audience:audience}).range(from, to))));
    const rows = lists.flatMap((list, i) => list.map(row => ({...row, audience:seen[i]})));
    return seen.length > 1 ? rows.sort((a, b) => b.last_visit_at.localeCompare(a.last_visit_at)) : rows;
  }

  function show(title, nodes) {
    const box = popup({title, onClose:() => box.element.remove()});
    box.body.append(...nodes);
    box.open();
  }
  // 이름과 칸이 여럿인 표. columns: [[칸 이름, 글자]]
  function table(rows, columns, {name = row => row.name, onClick} = {}) {
    const box = el('table', null, 'visit-table'), head = el('tr'), lines = el('tbody'), top = el('thead');
    head.append(el('th'), ...columns.map(([title]) => el('th', title)));
    lines.append(...rows.map(row => {
      const node = el('tr'), cell = el('td'), open = onClick && row.requests !== 0 && el('button', name(row));
      if (open) { open.type = 'button'; open.addEventListener('click', () => onClick(row)); }
      cell.append(open || name(row));
      node.append(cell, ...columns.map(([, value]) => el('td', value(row))));
      return node;
    }));
    top.append(head);
    box.append(top, lines);
    return box;
  }
  // 함께 볼 때 '모두 보기'의 칸은 방문자, 봇, 계정
  const partColumns = text => shown.map((audience, i) => [names[audience], ({parts}) => parts[i] ? text(parts[i]) : '']);

  // 상자 하나. choices: [{name, unit, rows:줄들, all:'모두 보기'를 누르면}]
  function panel(choices) {
    const box = card(null, {className:'visit-panel'}), unit = el('span', null, 'visit-unit'), rows = el('div', null, 'visit-rows'), more = button('모두 보기', {className:'visit-all'});
    let now;
    const draw = value => {
      now = choices[value];
      unit.textContent = now.rows.length ? now.unit : '';
      rows.replaceChildren(...now.rows.length ? now.rows : [empty('아직 기록이 없어요.')]);
      more.hidden = !now.all;
    };
    more.addEventListener('click', () => now.all());
    const head = el('div', null, 'visit-head');
    head.append(choices.length > 1 ? chips(choices.map(({name}, value) => ({value:String(value), label:name})), {selected:'0', label:choices[0].name, tabs:true, onChange:value => draw(Number(value))}).element : el('h2', choices[0].name), unit);
    box.append(head, rows, more);
    draw(0);
    return box;
  }
  // 많은 순서로 쌓은 줄들 → 상자의 한 탭
  function ranking(name, unit, rows, text, {rowName = row => row.name, onClick, columns} = {}) {
    const wide = columns ?? (shown.length > 1 ? partColumns(text) : [[unit, row => text(row.value)]]);
    return {name, unit, rows:rows.slice(0, shownRows).map(row => line(rowName(row), text(row.value), {share:row.value / rows[0].value, parts:row.parts, shown, ...onClick && {onClick:() => onClick(row)}})),
      all:(rows.length > shownRows || columns && rows.length) && (() => show(name, [table(rows, wide, {name:rowName, onClick})]))};
  }

  function draw(reports, rows) {
    const now = tabs[tab];
    who.replaceChildren(...tab === 'account' && accounts.length > 1 ? [accountPick()] : []);
    if (!reports.some(({total}) => total.requests)) {
      const box = card();
      box.append(empty('아직 기록이 없어요.'));
      body.replaceChildren(box);
      return;
    }
    // 떠난 기록이 아직 없으면 사용 시간 대신 조회로 센다.
    const by = reports.some(({total}) => total[now.by] > 0) ? now.by : 'views', text = by === now.by ? now.text : count, unit = by === now.by ? now.unit : '조회';
    const lists = name => reports.map(report => report[name]), ranked = (name, from, nameOf) => ranking(name, unit, stack(lists(from), nameOf, by), text);
    const pages = stack(lists('pages'), row => row.path, by).map(row => ({...row.row, ...row}));
    // 계정의 '모두 보기'에는 아직 연 적 없는 작업공간 화면도 0으로 있다.
    const unopened = tab === 'account' && accounts.find(({login_id}) => login_id === account)?.kind === 'person' ? screens.filter(({path}) => !reports[0].pages.some(row => row.path === path)).map(({path}) => ({path, views:0, requests:0, seconds:0, timed:0, scroll:null})) : [];
    const pageRanking = ranking(now.pages, unit, pages, text, {rowName:row => nameOf(row.path), onClick:openPage});
    pageRanking.all = () => show(now.pages, [table([...pages, ...unopened], now.columns ?? partColumns(text), {name:row => nameOf(row.path), onClick:openPage})]);
    body.replaceChildren(figures(reports, by, text), panel([pageRanking,
      ranking('클릭', '횟수', stack(lists('clicks'), row => clickName(row.name), 'count'), count),
      ranking('검색어', '횟수', stack(lists('searches'), row => row.name, 'count'), count)]),
    ...tab === 'account' ? [] : [panel([ranking('유입 경로', '방문', stack(lists('sources'), row => sourceName(row.host), 'visits'), count)])],
    panel([ranked('도시', 'places', placeName), ranked('기기', 'agents', row => deviceName(row.user_agent) || '알 수 없음'), ranked('브라우저', 'agents', row => browserName(row.user_agent) || '알 수 없음')]),
    ...tab === 'account' ? [] : [panel([{name:tab === 'all' ? '최근 방문' : now.name, unit:{all:'', bot:'요청'}[tab] ?? '최근 방문', rows:rows.slice(0, shownRows).map(person => personLine(person, Math.max(...rows.map(row => row.requests)))), all:rows.length > shownRows && openPeople}])]);
  }

  // 위의 숫자들과 막대. 전체는 셋의 요청 수가 곧 색의 이름표다.
  function figures(reports, by, text) {
    const box = card(null, {className:'visit-figures'}), numbers = el('div', null, 'visit-numbers'), below = el('div'), {measures} = tabs[tab];
    const axis = pick([['day', '날짜'], ['hour', '시간대']], {value:'day', label:'막대'});
    let measure = measures?.[0];
    const drawBars = () => below.replaceChildren(axis.value === 'hour' ? chart(hourBars(reports.map(({hours}) => hours), by), shown, text)
      : chart(reports[0].bars.map((bar, i) => ({label:barLabel(bar), parts:reports.map(({bars}) => measure ? measure.value(bars[i]) : bars[i].requests)})), shown, measure ? measure.text : count));
    const number = (tag, name, value, mark) => { const node = el(tag, null, 'visit-number'), title = el('span'); if (mark) title.append(dot(mark)); title.append(name); node.append(title, el('strong', value)); return node; };
    if (measures) {
      const nodes = measures.map(each => {
        const node = number('button', each.name, each.text(each.value(reports[0].total)));
        node.type = 'button';
        node.addEventListener('click', () => { measure = each; axis.value = 'day'; press(); drawBars(); });
        return node;
      }), press = () => nodes.forEach((node, i) => node.setAttribute('aria-pressed', String(measures[i] === measure)));
      press();
      numbers.append(...nodes);
    } else numbers.append(number('div', '요청', count(reports.reduce((sum, {total}) => sum + total.requests, 0))), ...reports.map(({total}, i) => number('div', names[shown[i]], count(total.requests), shown[i])));
    axis.addEventListener('change', drawBars);
    const head = el('div', null, 'visit-head');
    head.append(numbers, axis);
    box.append(head, below);
    drawBars();
    return box;
  }
  function accountPick() {
    const select = pick(accounts.map(({login_id, name}) => [login_id, name]), {value:account, label:'계정'});
    select.addEventListener('change', () => { account = select.value; void load(); });
    return select;
  }

  const personName = person => person.audience === 'account' ? accountName(person.account_id) : person.audience === 'bot' ? botName(person.bot_name) : `방문자 ${person.visitor_number}`;
  const deviceOf = person => [deviceName(person.user_agent), browserName(person.user_agent)].filter(Boolean).join(' ');
  const openers = {visitor:person => openVisitor(person), bot:bot => openBot(bot), account:person => openAccount(person)};
  // most: 봇 탭에서 가장 많은 요청 수
  const personLine = (person, most) => line(personName(person), tab === 'bot' ? count(person.requests) : whenText(person.last_visit_at), {mark:tab === 'all' && person.audience, onClick:() => openers[person.audience](person),
    note:[person.audience !== 'account' && placeName(person), person.audience !== 'bot' && deviceOf(person), tab === 'visitor' && sourceName(person.referrer_host)].filter(Boolean).join(' · '), ...tab === 'bot' && {share:person.requests / most, parts:[person.requests], shown}});
  // 온 사람 모두. 한 번에 열 줄씩 넘겨 본다.
  const openPeople = () => open(async () => {
    const all = [];
    for (let from = 0, more = true; more; from += 1000) { const rows = await readPeople(shown, span, from, from + 999); all.push(...from ? rows.filter(({audience}) => audience !== 'account') : rows); more = rows.length >= 1000; }
    const list = el('div'), most = Math.max(...all.map(row => row.requests));
    let at = 0;
    if (tab === 'all') all.sort((a, b) => b.last_visit_at.localeCompare(a.last_visit_at));
    const pager = createListPager(list, '목록 페이지', step => { at += step; drawPeople(); }), last = Math.ceil(all.length / listPageSize);
    const drawPeople = () => { list.replaceChildren(...all.slice(at * listPageSize, (at + 1) * listPageSize).map(person => personLine(person, most))); pager.update(at, at + 1 < last, last); };
    drawPeople();
    return [tab === 'all' ? '최근 방문' : tabs[tab].name, [list, pager.element]];
  });

  const fields = 'id,visited_at,audience,is_view,view_id,visit_id,path,account_id,visitor_id,visitor_number,bot_name,referrer_host,user_agent,visible_seconds,scroll_percent';
  const visits = () => blog.from('page_visits').select(fields).eq('host', 'hojinlee.com').order('visited_at', {ascending:false}).order('id', {ascending:false});
  const readVisits = () => visits().in('audience', shown).gte('visited_at', since);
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
  const openPage = ({path}) => open(async () => {
    const query = readVisits().eq('path', path).limit(50), rows = await read(tab === 'account' ? query.eq('account_id', account) : query);
    return [nameOf(path), rows.map(visit => line(whenText(visit.visited_at), stay(visit), {mark:tab === 'all' && visit.audience, note:tab === 'account' ? deviceOf(visit) : personName(visit)}))];
  });
  const openBot = bot => open(async () => {
    const rows = await read(readVisits().eq('bot_name', bot.bot_name).limit(50));
    return [botName(bot.bot_name), [el('p', bot.user_agent, 'visit-agent'), ...rows.map(visit => line(nameOf(visit.path), stay(visit), {note:whenText(visit.visited_at)}))]];
  });
  const openAccount = person => open(async () => {
    const rows = await read(readVisits().eq('account_id', person.account_id).limit(50));
    return [accountName(person.account_id), rows.map(visit => line(nameOf(visit.path), stay(visit), {note:whenText(visit.visited_at)}))];
  });
  const openVisitor = person => open(async () => {
    const [rows, acts] = await Promise.all([read(visits().eq('audience', 'visitor').eq('visitor_id', person.visitor_id).limit(200)),
      read(blog.from('page_events').select('view_id,event,detail').eq('visitor_id', person.visitor_id).in('event', ['click', 'search']).order('id', {ascending:false}).limit(500))]);
    return [personName(person), [el('p', person.user_agent, 'visit-agent'), ...visitsOf(rows.reverse(), acts.reverse()).flatMap(visit => {
      const head = el('h3', whenText(visit.at), 'visit-title');
      head.append(' ', el('small', visit.source));
      return [head, ...visit.pages.flatMap(visited => [line(nameOf(visited.path), stay(visited), {note:clock(visited.visited_at)}),
        ...visited.acts.map(({event, detail}) => event === 'click' ? ['클릭', clickName(detail.name ?? detail.element)] : ['검색', detail.q]).filter(([, text]) => text).map(([name, text]) => { const row = line(text, name); row.classList.add('visit-act'); return row; })])];
    })]];
  });

  void load();
  return {element, dispose() { disposed = true; }};
}
