// 작업일지: 에이전트들이 끝낸 일을 날마다 한 줄씩 훑고, 하나를 열면 어떻게 흘러갔고 무엇을 배웠는지 읽는다.
// 표는 work.task, work.request, work.fact. 적는 것은 에이전트가 MCP 도구 log_task로 하고, 화면은 읽기만 한다.
import { card, el, empty, page, pageHead } from '../../design/ui.js';
import { popup } from '../../design/popup.js';
import { createNotice } from '../../design/notice.js';
import { writerName } from '../../design/badges.js';
import { createListPager, revealPageTop } from '../../design/list-pager.js';
import { byDay, dayName, factRows, hasStory, kindName } from './worklog-logic.js';

const pageSize = 30;
const columns = 'id,writer,title,result,done_on,lesson,better_ask,request(id,said_on,quote),fact(id,kind,subject,value,evidence,corrects_id)';

export function mountWorklog({client, label}) {
  const element = page({className:'worklog-page'});
  const notice = createNotice(element);
  const box = card(null, {className:'worklog-card'}), list = el('div', null, 'worklog-list');
  const pager = createListPager(list, '작업일지 쪽', direction => void load(index + direction, true));
  box.append(list, pager.element);
  box.hidden = true;
  element.append(pageHead(label).element, box);
  const sheet = popup({wide:true});
  let writers = new Map(), index = 0, turn = 0, disposed = false;

  const who = key => { const writer = writers.get(key); return writerName(writer?.name ?? key, writer?.badge); };

  function row(task) {
    const item = el('li'), open = el('button', null, 'worklog-row'), name = el('span', null, 'worklog-name'), by = who(task.writer);
    open.type = 'button';
    name.append(el('span', task.title, 'worklog-title'));
    if (hasStory(task)) name.append(el('span', '글', 'ui-tag'));
    by.className = 'worklog-by';
    open.append(name, el('span', task.result, 'worklog-result'), by);
    open.addEventListener('click', () => read(task));
    item.append(open);
    return item;
  }

  // ---- 일 하나: 있는 것만 보인다
  function read(task) {
    const meta = el('p', null, 'worklog-meta');
    meta.append(who(task.writer), ' · ' + dayName(task.done_on));
    const nodes = [meta, el('p', task.result, 'worklog-text')];
    const section = (title, ...parts) => { nodes.push(el('h3', title, 'worklog-heading'), ...parts); };
    if (task.request.length) {
      const lines = el('ul', null, 'worklog-requests');
      lines.append(...[...task.request].sort((a, b) => a.said_on.localeCompare(b.said_on) || a.id - b.id).map(({said_on, quote}) => {
        const line = el('li');
        line.append(el('span', dayName(said_on), 'worklog-said'), el('span', quote));
        return line;
      }));
      section('요구사항', lines);
    }
    if (task.fact.length) section('팩트', factTable(task.fact));
    if (task.lesson) section('배울 것', el('p', task.lesson, 'worklog-text'));
    if (task.better_ask) section('다음에는 이렇게', el('p', task.better_ask, 'worklog-text'));
    sheet.heading.textContent = task.title;
    sheet.body.replaceChildren(...nodes);
    sheet.open();
  }
  function factTable(facts) {
    const table = el('table', null, 'worklog-facts'), head = el('thead'), top = el('tr'), body = el('tbody');
    for (const name of ['종류', '대상', '결과', '근거']) { const cell = el('th', name); cell.scope = 'col'; top.append(cell); }
    head.append(top);
    for (const fact of factRows(facts)) {
      const line = el('tr'), value = el('td');
      value.append(fact.replaced ? el('del', fact.value) : fact.value);
      line.append(el('td', kindName(fact.kind)), el('td', fact.subject), value, el('td', fact.evidence));
      body.append(line);
    }
    table.append(head, body);
    return table;
  }

  // ---- 목록: 끝난 날이 늦은 것부터 한 쪽씩
  async function load(next = index, moved = false) {
    const mine = ++turn;
    pager.setBusy(true);
    if (box.hidden || moved) notice.busy('불러오는 중…');
    try {
      const [tasks, names] = await Promise.all([
        client.schema('work').from('task').select(columns, {count:'exact'})
          .order('done_on', {ascending:false}).order('recorded_at', {ascending:false}).order('id')
          .range(next * pageSize, next * pageSize + pageSize - 1),
        client.schema('blog').from('writers').select('key,name,badge'),
      ]);
      if (disposed || mine !== turn) return;
      if (tasks.error || names.error) throw Error();
      writers = new Map(names.data.map(writer => [writer.key, writer]));
      index = next;
      const days = byDay(tasks.data).map(([day, items]) => {
        const group = el('section', null, 'worklog-day'), lines = el('ul');
        lines.append(...items.map(row));
        group.append(el('h2', dayName(day), 'worklog-date'), lines);
        return group;
      });
      list.replaceChildren(...days.length ? days : [empty('적힌 일이 없어요.')]);
      pager.update(index, (index + 1) * pageSize < tasks.count, Math.ceil(tasks.count / pageSize));
      box.hidden = false;
      notice.clear();
      if (moved) revealPageTop(list, true);
    } catch {
      if (!disposed && mine === turn) notice.bad('작업일지를 불러오지 못했어요. 메뉴를 다시 눌러 주세요.');
    } finally { if (mine === turn) pager.setBusy(false); }
  }

  element.append(sheet.element);
  void load();
  return {element, show:() => void load(), leave:sheet.close, dispose() { disposed = true; sheet.close(); }};
}
