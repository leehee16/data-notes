// 작업일지: 에이전트들이 한 일을 날마다 한 줄씩 훑고, 하나를 열면 날마다 어떻게 흘러갔고 무엇을 배웠는지 읽는다.
// 표는 work.task(일. number는 테스크 번호), work.epic(에픽), work.task_tag(일에 붙은 태그), work.log_entry(날짜별 줄), work.request, work.fact.
// 적기는 에이전트가 MCP 도구 log_task로, 또는 쓰기 권한이 있는 계정이 이 화면의 쓰기 폼으로 한다(worklog-form.js).
// 한 번에 모든 일을 읽어 두고 화면 안에서 찾고 거르고 날짜 경계로 쪽을 나눈다(통합 검색과 같은 방식).
import { canWrite } from '../../auth-session.js';
import { card, controls, el, empty, filter, icon, page, pageHead, searchBox, summary as summaryLine } from '../../design/ui.js';
import { tagMark, tagText } from '../../design/tag.js';
import { popup } from '../../design/popup.js';
import { createNotice } from '../../design/notice.js';
import { writerMark, writerName } from '../../design/badges.js';
import { createListPager, revealPageTop } from '../../design/list-pager.js';
import {
  allEntries, dayHeading, dayName, entityNamesByTask, factRows, filterEntries, groupDays, kindName,
  pageDays, tagNamesByTask, taskDays, usedTags, writerSeqs,
} from './worklog-logic.js';
import { mountWorklogForm, taskEditor } from './worklog-form.js';

const pageSize = 30; // 한 쪽의 줄 수. 하루는 쪼개지 않으므로 길이 조금 넘칠 수 있다
const batch = 1000; // 한 번에 읽는 줄. 더 있으면 이어 읽는다
const taskColumns = 'id,number,writer,title,recorded_at,epic(name),log_entry(log_date,result,lesson,better_ask),'
  + 'request(id,said_on,quote),fact(id,kind,subject,value,evidence,corrects_id)';

async function all(query) {
  const rows = [];
  while (true) {
    const {data, error} = await query().range(rows.length, rows.length + batch - 1);
    if (error) throw error;
    rows.push(...data);
    if (data.length < batch) return rows;
  }
}

export function mountWorklog({client, label, params, access}) {
  const element = page({className:'worklog-page'});
  const notice = createNotice(element);
  const editable = canWrite(access); // 읽기 계정에는 쓰기 버튼도 편집 칸도 만들지 않는다 (#200)
  const box = card(null, {className:'worklog-card ui-card-flat'});
  const search = searchBox('작업일지');
  search.maxLength = 200;
  const count = summaryLine();
  count.classList.add('worklog-count');
  const picks = filter({onReset:() => { clearFilters(); reset(); }});
  const list = el('div', null, 'worklog-list');
  const pager = createListPager(list, '작업일지 쪽', direction => void turnPage(direction));
  const toolbar = controls(search, count, picks.element); // 카드 첫 줄: 검색·건수·필터·쓰기
  toolbar.classList.add('ui-card-top');
  box.append(toolbar, list, pager.element);
  box.hidden = true;
  const head = pageHead(label); // 화면 이름은 읽기 프로그램에만
  const form = editable ? mountWorklogForm({client, notice, onSaved: async () => {
    const loaded = await load(true);
    if (loaded) { index = 0; draw(true); } // 새로 적은 일이 가장 위에 보이게 첫 쪽으로
    return loaded;
  }}) : null;
  if (form) {
    // 필터 버튼과 같은 모양(.ui-tool). 좁은 화면에서는 controls.css가 그림만 남긴다
    const write = el('button', null, 'ui-tool');
    write.type = 'button';
    write.setAttribute('aria-label', '작업일지 쓰기');
    write.append(icon('plus'), '작업일지 쓰기');
    write.addEventListener('click', () => form.open());
    toolbar.append(write);
  }
  element.append(head.element, box);
  const sheet = popup({wide:true});

  // 고른 조건. ''와 'all'은 전체
  const filters = {writer:'', epic:'', tag:'', period:'all', hasStory:false};
  const clearFilters = () => Object.assign(filters, {writer:'', epic:'', tag:'', period:'all', hasStory:false});
  let tasks = [], entries = [], writers = new Map(), pages = [], index = 0, turn = 0, disposed = false, editing = null;
  let tagsOf = new Map(), seqs = new Map(), epicOrder = [];

  const who = key => { const writer = writers.get(key); return writerName(writer?.name ?? key, writer?.badge); };
  const narrowed = () => Boolean(search.value.trim() || filters.writer || filters.epic || filters.tag || filters.period !== 'all' || filters.hasStory);

  // 줄 앞: '에픽 … 순번' 상자와 그 뒤의 작성자 배지. 색은 worklog.css가 에픽 이름으로 정한다
  function lead(task) {
    const line = el('span', null, 'worklog-lead'), box = el('span', null, 'ui-tag worklog-badge'), writer = writers.get(task.writer);
    const mark = writerMark(writer?.name ?? task.writer, writer?.badge);
    mark.className = 'worklog-writer-mark';
    if (task.epic) box.dataset.epic = task.epic.name;
    box.append(el('span', task.epic?.name ?? '', 'worklog-badge-epic'), el('span', String(seqs.get(task.id)), 'worklog-badge-seq'));
    line.append(box, mark);
    return line;
  }

  // 목록의 한 줄은 배지 상자, 작성자 배지, 제목, 번호만. 결과·태그·팩트는 눌러서 여는 상세에
  function row({task}) {
    const item = el('li'), open = el('button', null, 'worklog-row');
    open.type = 'button';
    open.append(lead(task), el('span', task.title, 'worklog-title'), el('span', `#${task.number}`, 'worklog-number'));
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
    if (!editable) { // 쓰기 권한이 있으면 아래 편집 칸이 에픽과 태그를 보여 주므로 여기서는 읽기 계정에만 붙인다
      if (task.epic) meta.append(el('span', task.epic.name, 'ui-tag'));
      for (const tag of task.tags ?? []) meta.append(tagMark(tag));
    }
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

  // ---- 필터 판: 작성자, 에픽, 태그, 기간, 글 있는 일만. 다른 화면과 같은 필터 버튼(design/ui.js)
  function drawFilters() {
    const used = new Set(tasks.map(task => task.writer));
    const writerKeys = [...writers.keys()].filter(key => used.has(key));
    for (const key of used) if (!writerKeys.includes(key)) writerKeys.push(key);
    if (filters.writer && !used.has(filters.writer)) filters.writer = '';

    const presentEpics = new Set(tasks.map(task => task.epic?.name).filter(Boolean));
    const epicNames = epicOrder.filter(name => presentEpics.has(name));
    for (const name of presentEpics) if (!epicNames.includes(name)) epicNames.push(name);
    if (filters.epic && !presentEpics.has(filters.epic)) filters.epic = '';

    const tagNames = usedTags(tasks);
    if (filters.tag && !tagNames.includes(filters.tag)) filters.tag = '';

    // 고를 것이 '전체'뿐인 칸은 두지 않는다
    const group = (label, key, choices, none = '') => choices.length ? [{
      label, active:filters[key] !== none,
      options:[[none, '전체'], ...choices].map(([value, text]) => ({value, label:text, pressed:filters[key] === value, tag:key === 'tag' && value !== none})),
      onPick:value => { filters[key] = value; reset(); },
    }] : [];
    picks.set([
      ...group('작성자', 'writer', writerKeys.map(key => [key, writers.get(key)?.name ?? key])),
      ...group('에픽', 'epic', epicNames.map(name => [name, name])),
      ...group('태그', 'tag', tagNames.map(name => [name, tagText(name)])),
      ...group('기간', 'period', [['7', '최근 7일'], ['30', '최근 30일']], 'all'),
      {label:'글', multi:true, active:filters.hasStory,
        options:[{value:'story', label:'글 있는 일만', pressed:filters.hasStory}],
        onPick:() => { filters.hasStory = !filters.hasStory; reset(); }},
    ]);
  }
  // 조건이 바뀌면 첫 쪽부터 다시 그리고, 판의 눌림도 맞춘다
  function reset() {
    index = 0;
    drawFilters();
    draw();
  }

  // ---- 목록: 거른 날짜별 줄을 하루 단위로 쪽 나눠 그린다
  function draw(moved = false) {
    const shown = filterEntries(entries, {...filters, query:search.value}, new Date());
    const groups = groupDays(shown);
    pages = pageDays(groups, pageSize);
    if (index >= pages.length) index = Math.max(0, pages.length - 1);
    if (index < 0) index = 0;
    const days = (pages[index] ?? []).map(({day, lines}) => {
      const group = el('section', null, 'worklog-day'), ul = el('ul');
      ul.append(...lines.map(row));
      group.append(el('h2', dayHeading(day, lines.length), 'worklog-date'), ul);
      return group;
    });
    list.replaceChildren(...days.length ? days : [empty(narrowed() ? '조건에 맞는 일이 없어요.' : '적힌 일이 없어요.')]);
    const shownCount = groups.reduce((sum, group) => sum + group.count, 0);
    count.textContent = narrowed() ? `${shownCount}건 · 전체 ${entries.length}건` : `${entries.length}건`;
    pager.update(index, index + 1 < pages.length, pages.length);
    if (moved) revealPageTop(list, true);
  }

  function turnPage(direction) {
    const next = index + direction;
    if (next < 0 || next >= pages.length) return;
    index = next;
    draw(true);
  }

  // 모두 읽었으면 true를 돌려준다(저장 안내가 이 읽기의 notice.clear에 지워지지 않게)
  async function load(moved = false) {
    const mine = ++turn;
    pager.setBusy(true);
    if (box.hidden || moved) notice.busy('불러오는 중…');
    try {
      // 연결된 엔티티 이름·별칭은 검색·태그 필터 확장용이다. 못 읽으면(권한 없음 등) 이름 없이 목록은 그대로 연다
      const optional = query => all(query).catch(() => []);
      const [taskRows, links, tagRows, names, epics, tagEntities, entities] = await Promise.all([
        all(() => client.schema('work').from('task').select(taskColumns).order('number', {ascending:false})),
        all(() => client.schema('work').from('task_tag').select('task_id,tag_id').order('task_id').order('tag_id')),
        all(() => client.schema('work').from('tags').select('id,name').order('id')),
        client.schema('blog').from('writers').select('key,name,badge'),
        all(() => client.schema('work').from('epic').select('name').order('position').order('name')),
        optional(() => client.schema('blog').from('tag_entities').select('tag_id,entity_id').order('tag_id')),
        optional(() => client.schema('blog').from('entities').select('id,name,aliases,archived_at').order('id')),
      ]);
      if (disposed || mine !== turn) return false;
      if (names.error) throw Error();
      writers = new Map((names.data ?? []).map(writer => [writer.key, writer]));
      tagsOf = tagNamesByTask(links, tagRows);
      const entityNamesOf = entityNamesByTask(links, tagEntities, entities);
      tasks = taskRows.map(task => ({...task, tags:tagsOf.get(task.id) ?? [],
        entityNames:entityNamesOf.get(task.id) ?? []}));
      entries = allEntries(tasks);
      seqs = writerSeqs(tasks);
      epicOrder = epics.map(epic => epic.name);
      // 배지 상자의 폭은 가장 긴 에픽 이름에 맞춘다(worklog.css가 안 보이는 줄로 자리를 잡는다)
      list.style.setProperty('--epic-names', `"${epicOrder.map(name => name.replace(/["\\]/g, '\\$&')).join('\\a ')}"`);
      drawFilters();
      draw();
      box.hidden = false;
      notice.clear();
      return true;
    } catch {
      if (!disposed && mine === turn) notice.bad('작업일지를 불러오지 못했어요. 메뉴를 다시 눌러 주세요.');
      return false;
    } finally { if (mine === turn) pager.setBusy(false); }
  }

  search.addEventListener('input', () => { index = 0; draw(); });

  // 주소에 ?task=번호가 있으면 그 테스크를 연다(대시보드 검색에서 온다)
  async function openAsked(number) {
    const found = tasks.find(task => task.number === number);
    if (found) { read(found); return; }
    const {data, error} = await client.schema('work').from('task').select(taskColumns).eq('number', number).maybeSingle();
    if (disposed) return;
    if (error || !data) notice.bad('그 테스크를 열지 못했어요.');
    else read({...data, tags:tagsOf.get(data.id) ?? []});
  }

  element.append(sheet.element);
  if (form) element.append(form.element);
  const asked = params?.get('task') ?? '';
  void load().then(() => { if (!disposed && /^\d{1,9}$/.test(asked)) void openAsked(Number(asked)); });
  return {element, show:() => void load(),
    leave:() => { editing?.dispose(); editing = null; sheet.close(); picks.close(); form?.close(); },
    dispose() { disposed = true; editing?.dispose(); editing = null; sheet.close(); picks.close(); form?.close(); }};
}
