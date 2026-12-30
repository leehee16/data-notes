// 작업일지: 에이전트들이 한 일을 날마다 한 줄씩 훑고, 하나를 열면 날마다 어떻게 흘러갔고 무엇을 배웠는지 읽는다.
// 표는 work.task(일. number는 테스크 번호), work.epic(에픽), work.log_entry(날짜별 줄), work.request, work.fact.
// 적기는 에이전트가 MCP 도구 log_task로, 또는 권한이 있는 계정이 이 화면의 쓰기 폼(worklog-form.js)으로 한다.
import { canWrite } from '../../auth-session.js';
import { button, card, el, empty, page, pageHead } from '../../design/ui.js';
import { popup } from '../../design/popup.js';
import { createNotice } from '../../design/notice.js';
import { writerName } from '../../design/badges.js';
import { createListPager, revealPageTop } from '../../design/list-pager.js';
import { byDay, dayName, factRows, hasStory, isFutureDay, kindName, taskDays } from './worklog-logic.js';
import { mountWorklogForm, taskEditor } from './worklog-form.js';

const pageSize = 30;
const taskColumns = 'id,number,writer,title,recorded_at,epic(name),log_entry(log_date,result,lesson,better_ask),'
  + 'request(id,said_on,quote),fact(id,kind,subject,value,evidence,corrects_id)';
const columns = `log_date,result,task(${taskColumns})`;

export function mountWorklog({client, label, params, access}) {
  const element = page({className:'worklog-page'});
  const notice = createNotice(element);
  const editable = canWrite(access); // 읽기 계정에는 쓰기 버튼도 편집 칸도 만들지 않는다 (#200)
  const box = card(null, {className:'worklog-card'}), list = el('div', null, 'worklog-list');
  const pager = createListPager(list, '작업일지 쪽', direction => void load(index + direction, true));
  box.append(list, pager.element);
  box.hidden = true;
  const head = pageHead(label);
  head.heading.className = 'worklog-page-title'; // pageHead 기본값은 화면 낭독 전용이라 제목이 보이지 않는다
  const form = editable ? mountWorklogForm({client, notice, onSaved: () => load(0, true)}) : null;
  if (form) head.actions.append(button('+ 작업일지 쓰기', {className:'worklog-write', onClick:() => form.open()}));
  element.append(head.element, box);
  const sheet = popup({wide:true});
  let writers = new Map(), index = 0, turn = 0, disposed = false, editing = null;

  const who = key => { const writer = writers.get(key); return writerName(writer?.name ?? key, writer?.badge); };

  function row({task, result, log_date}) {
    const item = el('li'), open = el('button', null, 'worklog-row'), name = el('span', null, 'worklog-name'), by = who(task.writer);
    open.type = 'button';
    name.append(el('span', `#${task.number}`, 'worklog-number'), el('span', task.title, 'worklog-title'));
    if (task.epic) name.append(el('span', task.epic.name, 'ui-tag worklog-epic'));
    if (isFutureDay(log_date)) name.append(el('span', '예약', 'ui-tag worklog-reserved'));
    if (hasStory(task)) name.append(el('span', '글', 'ui-tag'));
    by.className = 'worklog-by';
    open.append(name, el('span', result, 'worklog-result'), by);
    open.addEventListener('click', () => read(task));
    item.append(open);
    return item;
  }

  // ---- 일 하나: 한 날 전부. 있는 것만 보인다
  function dated(pairs) {
    const lines = el('ul', null, 'worklog-requests');
    lines.append(...pairs.map(([day, text]) => {
      const line = el('li');
      line.append(el('span', dayName(day), 'worklog-said'), el('span', text));
      return line;
    }));
    return lines;
  }
  function read(task) {
    const meta = el('p', null, 'worklog-meta'), days = taskDays(task);
    meta.append(who(task.writer), el('span', `#${task.number}`, 'worklog-number'));
    if (task.epic) meta.append(el('span', task.epic.name, 'ui-tag'));
    const nodes = [meta];
    editing?.dispose();
    editing = null;
    if (editable) { editing = taskEditor(task, {client, notice, onChange: () => load()}); nodes.push(editing.element); }
    nodes.push(dated(days.map(({log_date, result}) => [log_date, result])));
    const section = (title, part) => { nodes.push(el('h3', title, 'worklog-heading'), part); };
    if (task.request.length) {
      section('요구사항', dated([...task.request].sort((a, b) => a.said_on.localeCompare(b.said_on) || a.id - b.id).map(({said_on, quote}) => [said_on, quote])));
    }
    if (task.fact.length) section('팩트', factTable(task.fact));
    for (const [title, field] of [['배울 것', 'lesson'], ['다음에는 이렇게', 'better_ask']]) {
      const written = days.filter(day => day[field]).map(day => [day.log_date, day[field]]);
      if (written.length) section(title, dated(written));
    }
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

  // ---- 목록: 한 날이 늦은 것부터 한 쪽씩. 다 읽었으면 true를 돌려준다(저장 뒤 성공 안내를 가리기 위해)
  async function load(next = index, moved = false) {
    const mine = ++turn;
    pager.setBusy(true);
    if (box.hidden || moved) notice.busy('불러오는 중…');
    try {
      const [entries, names] = await Promise.all([
        client.schema('work').from('log_entry').select(columns, {count:'exact'})
          .order('log_date', {ascending:false}).order('task_id')
          .range(next * pageSize, next * pageSize + pageSize - 1),
        client.schema('blog').from('writers').select('key,name,badge'),
      ]);
      if (disposed || mine !== turn) return false;
      if (entries.error || names.error) throw Error();
      writers = new Map(names.data.map(writer => [writer.key, writer]));
      index = next;
      const days = byDay(entries.data).map(([day, items]) => {
        const group = el('section', null, 'worklog-day'), lines = el('ul');
        lines.append(...items.map(row));
        group.append(el('h2', dayName(day), 'worklog-date'), lines);
        return group;
      });
      list.replaceChildren(...days.length ? days : [empty('적힌 일이 없어요.')]);
      pager.update(index, (index + 1) * pageSize < entries.count, Math.ceil(entries.count / pageSize));
      box.hidden = false;
      notice.clear();
      if (moved) revealPageTop(list, true);
      return true;
    } catch {
      if (!disposed && mine === turn) notice.bad('작업일지를 불러오지 못했어요. 메뉴를 다시 눌러 주세요.');
      return false;
    } finally { if (mine === turn) pager.setBusy(false); }
  }

  // 주소에 ?task=번호가 있으면 그 테스크를 연다(대시보드 검색에서 온다)
  async function openAsked(number) {
    const {data, error} = await client.schema('work').from('task').select(taskColumns).eq('number', number).maybeSingle();
    if (disposed) return;
    if (error || !data) notice.bad('그 테스크를 열지 못했어요.');
    else read(data);
  }

  element.append(sheet.element);
  if (form) element.append(form.element);
  const asked = params?.get('task') ?? '';
  void load().then(() => { if (!disposed && /^\d{1,9}$/.test(asked)) void openAsked(Number(asked)); });
  return {element, show:() => void load(), leave:() => { editing?.dispose(); editing = null; sheet.close(); form?.close(); },
    dispose() { disposed = true; editing?.dispose(); editing = null; sheet.close(); form?.close(); }};
}
