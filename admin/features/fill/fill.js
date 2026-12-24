// 데이터 채우기: 단계마다 모든 줄을 보고, 빈 것을 채우고, 점검에 걸린 것을 확인한다.
// 단계, 칸, 고를 답, 누가 정했는지, 이어진 줄은 창구가 DB의 구조에서 읽어 보낸다. 여기에는 표도 칸도 답도 적지 않는다.
import {button, card, chips, controls, el, empty, filter, page, pageHead, searchBox, sorter} from '../../design/ui.js';
import {createNotice} from '../../design/notice.js';
import {createApi, reason} from './fill-api.js';
import {byCheck, dayText, emptyChoice, filterGroups, request} from './fill-logic.js';
import {createRecord} from './fill-record.js';
import {answers, factList, tags} from './fill-parts.js';

const CHECKS = 'checks'; // 단계가 아닌 보기: 어느 단계에도 없는 것까지 걸린 점검 전부

export function mountFill({client, label}) {
  const element = page({className:'fill-page'});
  const notice = createNotice(element);
  const stop = new AbortController();
  const call = createApi(client, stop.signal);
  const head = pageHead(label, {onRefresh:() => start()});
  const box = card();
  element.append(head.element, box);
  const record = createRecord({call, notice, onClose:changed => { if (changed) void reload(); }});

  let levels = [], problems = [], view = null, turn = 0;
  const states = new Map(); // 단계마다 찾는 말, 고른 필터, 순서를 따로 기억한다
  const state = () => { if (!states.has(view)) states.set(view, {q:'', choice:emptyChoice(), oldest:false, facets:null}); return states.get(view); };

  const tabRow = el('div', null, 'ui-card-tabs');
  const bar = el('div'), count = el('p', null, 'fill-count'), list = el('ul', null, 'fill-list'), foot = el('div', null, 'fill-more');
  count.setAttribute('role', 'status');

  async function start() {
    head.setBusy(true);
    notice.busy('불러오는 중…');
    try {
      ({levels, problems} = await call('open'));
      view ??= levels[0]?.key;
      const tabs = chips([...levels.map(level => ({value:level.key, label:level.label})), {value:CHECKS, label:'점검'}],
        {tabs:true, selected:view, label:'단계', onChange:value => { view = value; void show(); }});
      tabRow.replaceChildren(tabs.element, head.actions);
      box.replaceChildren(tabRow, bar, count, list, foot);
      await show();
    } catch (error) {
      if (stop.signal.aborted) return;
      notice.bad(reason(error, '데이터를 불러오지 못했어요. 새로고침을 눌러 주세요.'));
    } finally { head.setBusy(false); }
  }

  let tools = null;
  function show() {
    list.replaceChildren(); foot.replaceChildren(); count.textContent = ''; bar.replaceChildren(); tools = null;
    if (view === CHECKS) { turn++; notice.clear('busy'); showChecks(); return; }
    const now = state(), level = levels.find(item => item.key === view);
    const search = searchBox(level.label);
    search.value = now.q;
    let wait;
    search.addEventListener('input', () => { clearTimeout(wait); wait = setTimeout(() => { now.q = search.value; void load(); }, 300); });
    const order = sorter([['new', '최신순'], ['old', '오래된순']], {value:now.oldest ? 'old' : 'new'});
    order.select.addEventListener('change', () => { now.oldest = order.select.value === 'old'; void load(); });
    const change = choice => { now.choice = choice; paintFilter(); void load(); };
    const sift = filter({onReset:() => change(emptyChoice())});
    const paintFilter = () => sift.set(now.facets ? filterGroups(now.facets, now.choice, change) : []);
    tools = {paintFilter};
    paintFilter();
    bar.replaceChildren(controls(search, sift.element, order.element));
    return load();
  }

  const ask = (key, now, offset) => call('rows', {level:key, q:now.q, filter:request(now.choice), oldest:now.oldest, offset});
  // keep: 이미 펼쳐 둔 만큼 다시 읽어서 보던 자리를 지킨다
  async function load(keep = 0) {
    const mine = ++turn, key = view, now = state();
    notice.busy('불러오는 중…');
    try {
      let result = await ask(key, now, 0);
      const rows = result.rows;
      while (rows.length < keep && result.more && mine === turn) { const next = await ask(key, now, rows.length); rows.push(...next.rows); result = {...result, more:next.more}; }
      if (mine !== turn) return;
      now.facets = result.facets;
      tools?.paintFilter();
      count.textContent = `${result.total.toLocaleString('ko-KR')}건`;
      list.replaceChildren(...rows.map(row => line(result.table, key, row)));
      if (!rows.length) list.append(empty(now.q || Object.keys(request(now.choice)).length ? '맞는 줄이 없어요.' : '아직 줄이 없어요.'));
      more(result.more, key, now);
      notice.clear('busy');
    } catch (error) {
      if (stop.signal.aborted || mine !== turn) return;
      notice.bad(reason(error, '목록을 불러오지 못했어요. 새로고침을 눌러 주세요.'));
    }
  }
  function more(yes, key, now) {
    foot.replaceChildren();
    if (!yes) return;
    const next = button('더 보기', {small:true, onClick:async () => {
      const mine = turn;
      next.disabled = true;
      try {
        const result = await ask(key, now, list.querySelectorAll('.fill-row').length);
        if (mine !== turn) return;
        list.append(...result.rows.map(row => line(result.table, key, row)));
        more(result.more, key, now);
      } catch (error) {
        if (stop.signal.aborted || mine !== turn) return;
        next.disabled = false;
        notice.bad(reason(error, '더 불러오지 못했어요. 다시 눌러 주세요.'));
      }
    }});
    foot.append(next);
  }
  // 고친 뒤: 단계의 수와 점검도 같이 새로 읽는다
  async function reload() {
    try { ({levels, problems} = await call('open')); } catch { /* 아래에서 목록을 읽다가 실패를 알린다 */ }
    if (view === CHECKS) show(); else await load(list.querySelectorAll('.fill-row').length);
  }

  function line(table, key, row) {
    const item = el('li', null, 'fill-row');
    const open = el('button', null, 'fill-open');
    open.type = 'button';
    const title = el('span', null, 'fill-title');
    title.append(el('span', row.title), el('span', dayText(row.at), 'fill-day'));
    open.append(title, ...[factList(table.columns, row.cells), tags(row)].filter(Boolean));
    open.addEventListener('click', () => record.open({level:key, key:row.key}));
    item.append(open);
    if (row.asks.length) item.append(answers(row.asks, (one, value) => save(one, row, value)));
    return item;
  }
  // 목록에서 바로 고르기. 고른 줄은 다시 읽을 때까지 그 자리에 둔다
  let settle;
  async function save(one, row, value) {
    const saved = await record.answer({kind:one.kind, key:row.key[0], answer:value});
    if (saved) { clearTimeout(settle); settle = setTimeout(recount, 1500); }
    return saved;
  }
  async function recount() {
    const mine = turn, key = view, now = state();
    if (view === CHECKS) return;
    try {
      const result = await ask(key, now, 0);
      if (mine !== turn) return;
      now.facets = result.facets;
      tools?.paintFilter();
      count.textContent = `${result.total.toLocaleString('ko-KR')}건`;
    } catch { /* 수만 늦게 바뀐다. 목록은 그대로다 */ }
  }

  function showChecks() {
    count.textContent = `${problems.length.toLocaleString('ko-KR')}건`;
    if (!problems.length) { list.append(empty('걸린 점검이 없어요.')); return; }
    for (const [check, found] of byCheck(problems)) {
      const group = el('li', null, 'fill-group');
      const rows = el('ul', null, 'fill-list');
      group.append(el('h2', `${check} ${found.length}`), rows);
      for (const problem of found) {
        const item = el('li');
        const node = el(problem.table ? 'button' : 'div', null, 'fill-open');
        const title = el('span', null, 'fill-title');
        title.append(el('span', problem.object), el('span', dayText(problem.started_at), 'fill-day'));
        node.append(title);
        if (problem.detail) node.append(el('span', problem.detail, 'fill-detail'));
        if (problem.table) {
          node.type = 'button';
          node.append(tagLine(problem.place));
          node.addEventListener('click', () => record.open({table:problem.table, key:problem.key}));
        }
        item.append(node);
        rows.append(item);
      }
      list.append(group);
    }
  }
  const tagLine = text => { const node = el('span', null, 'fill-tags'); node.append(el('span', text, 'ui-tag')); return node; };

  void start();
  return {element, dispose() { stop.abort(); clearTimeout(settle); record.dispose(); }};
}
