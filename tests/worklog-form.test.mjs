// 작업일지 쓰기 폼과 상세 팝업의 태그·에픽 편집(#221). 브라우저 없이 화면 함수를 돌리기 위한 작은 DOM 흉내를 쓴다.
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';
import { canWrite } from '../admin/auth-session.js';
import { allEntries, byDay, dayHeading, dayName, entityNamesByTask, factRows, filterEntries, groupDays, hasStory, isFutureDay, keySuffix, kindName, kstDay, pageDays, tagNamesByTask, taskDays, taskKey, taskPayload, usedTags, writerSeqs } from '../admin/features/worklog/worklog-logic.js';
import { parseTags, replaceTag, sameTag, tagLimitMessage, validTags } from '../admin/shared/taxonomy/draft-taxonomy.js';
import { workEpics } from '../admin/shared/taxonomy/epics.js';

// ---- 브라우저 대신 쓰는 작은 DOM
function fakeNode(tag) {
  const node = {
    tag, children: [], className: '', textContent: '', type: '', hidden: false, disabled: false,
    value: '', placeholder: '', maxLength: 0, rows: 0, dataset: {}, style: {setProperty(name, value) { node.style[name] = value; }}, attrs: {}, handlers: {}, classes: new Set(),
    get childNodes() { return node.children; },
    classList: {
      add(...names) { for (const name of names) node.classes.add(name); },
      remove(...names) { for (const name of names) node.classes.delete(name); },
      contains(name) { return node.classes.has(name); },
    },
    setAttribute(name, value) { node.attrs[name] = value; },
    getAttribute(name) { return node.attrs[name]; },
    addEventListener(type, run) { node.handlers[type] = run; },
    append(...items) { node.children.push(...items.filter(Boolean)); },
    replaceChildren(...items) { node.children = items.filter(Boolean); },
    remove() {},
    focus() { node.focused = true; },
  };
  return node;
}
const el = (tag, text, className) => {
  const node = fakeNode(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== null && text !== '') node.textContent = text;
  return node;
};
const walk = (node, visit) => { visit(node); for (const child of node.children ?? []) walk(child, visit); };
const findAll = (root, test) => { const found = []; walk(root, node => { if (test(node)) found.push(node); }); return found; };

const button = (text, {primary = false, small = false, submit = false, onClick, className} = {}) => {
  const node = el('button', text, ['button', primary && 'button-primary', small && 'button-small', className].filter(Boolean).join(' '));
  node.type = submit ? 'submit' : 'button';
  if (onClick) node.addEventListener('click', onClick);
  return node;
};
const tagText = name => '#' + name;
const tagMark = (name, {className} = {}) => el('span', tagText(name), ['ui-tag', className].filter(Boolean).join(' '));
const field = (label, control) => { const node = el('label', null, 'ui-field'); node.append(el('span', label), control); return node; };
const page = ({className = ''} = {}) => el('section', null, ('ui-page ' + className).trim());
const card = (title, {className = ''} = {}) => el('section', null, ('ui-card ' + className).trim());
const empty = text => el('p', text, 'ui-empty');
const pageHead = title => {
  const element = el('header', null, 'ui-page-head'), heading = el('h1', title, 'quota-sr-only'), actions = el('div', null, 'ui-page-head-actions');
  element.append(heading, actions);
  return {element, heading, actions};
};
const writerName = name => el('span', name);
const writerMark = name => { const node = el('span'); node.setAttribute('aria-label', name); return node; };
const filter = () => {
  const view = {element:el('div', null, 'ui-filter'), groups:[], set:groups => { view.groups = groups; }, close() {}};
  return view;
};
const controls = (...nodes) => { const node = el('div', null, 'ui-controls'); node.append(...nodes); return node; };
const searchBox = subject => { const node = el('input', null, 'control ui-search'); node.type = 'search'; node.placeholder = subject + ' 검색'; return node; };
const summaryLine = () => el('p', null, 'ui-summary');
const createListPager = () => ({element:el('div', null, 'list-pager'), setBusy() {}, update() {}});
const revealPageTop = () => {};
const notice = () => {
  const calls = {ok:[], bad:[], busy:[], clear:[]};
  return {calls, ok:text => calls.ok.push(text), bad:text => calls.bad.push(text), busy:text => calls.busy.push(text), clear:tone => calls.clear.push(tone ?? '')};
};
const popups = () => {
  const list = [];
  const popup = (options = {}) => {
    const box = {
      options, element: el('dialog'), heading: el('h2'), body: el('div'), foot: el('div'),
      isOpen: false, opened: 0, closed: 0, busy: undefined,
      open(focus) { box.opened++; box.focus = focus; box.isOpen = true; },
      close() { box.closed++; box.isOpen = false; options.onClose?.(); },
      requestClose() { box.close(); },
      setBusy(on) { box.busy = on; },
      ask: async () => false,
    };
    list.push(box);
    return box;
  };
  return {list, popup};
};
const settle = () => new Promise(resolve => setTimeout(resolve, 10));
// 다른 자바스크립트 세계(vm)에서 만든 값은 JSON으로 옮겨 비교한다
const plain = value => JSON.parse(JSON.stringify(value));

// 표와 함수를 답하는 가짜 Supabase 클라이언트. rpc는 부른 기록을 남긴다
function makeClient({writers = [], tasks = [], task = null, epics = [], taskTags = [], tags = [], rpc = {}} = {}) {
  const calls = [];
  const tables = new Map([
    ['blog.writers', {data:writers, error:null}],
    ['work.task', {data:task ? [...tasks, task] : tasks, error:null}],
    ['work.task_tag', {data:taskTags, error:null}],
    ['work.tags', {data:tags, error:null}],
    ['work.epic', {data:epics, error:null}],
  ]);
  const chain = result => {
    const node = {};
    for (const name of ['select', 'eq', 'is', 'order', 'limit', 'lte', 'gte']) node[name] = () => node;
    node.range = () => Promise.resolve(result);
    node.maybeSingle = () => Promise.resolve(result);
    node.then = (resolve, reject) => Promise.resolve(result).then(resolve, reject);
    return node;
  };
  const client = {
    schema: name => ({
      from: table => chain(tables.get(`${name}.${table}`) ?? {data:[], error:null}),
      rpc: (fn, args) => {
        calls.push({fn, args});
        const answer = typeof rpc[fn] === 'function' ? rpc[fn](args) : (rpc[fn] ?? {data:null, error:null});
        return {abortSignal:() => Promise.resolve(answer), then:(resolve, reject) => Promise.resolve(answer).then(resolve, reject)};
      },
    }),
  };
  return {client, calls};
}

// import 문은 여러 줄에 걸칠 수 있다(worklog.js의 worklog-logic.js 불러오기)
const strip = source => source.replaceAll('export ', '').replace(/^import[\s\S]*?from\s+['"][^'"]+['"];$/gm, '');
const formSource = strip(await readFile(new URL('../admin/features/worklog/worklog-form.js', import.meta.url), 'utf8'));
const worklogSource = strip(await readFile(new URL('../admin/features/worklog/worklog.js', import.meta.url), 'utf8'));

// worklog-form.js를 브라우저 없이 돌린다
function loadForm(popup) {
  return runInNewContext(formSource + '\n({mountWorklogForm, taskEditor})',
    {el, field, tagMark, button, popup, parseTags, tagLimitMessage, validTags, replaceTag, sameTag, workEpics, keySuffix, taskPayload, kstDay, AbortSignal});
}
// worklog.js를 브라우저 없이 돌린다. form은 화면이 쓰는 쓰기 폼과 편집 칸
function loadScreen({form, popup, screenNotice}) {
  return runInNewContext(worklogSource + '\n({mountWorklog})', {
    canWrite, tagMark, tagText, card, controls, el, empty, filter, icon:() => el('svg'), writerMark, writerSeqs, page, pageHead, searchBox, summaryLine:summaryLine, popup, createNotice:() => screenNotice,
    writerName, createListPager, revealPageTop,
    allEntries, dayHeading, dayName, entityNamesByTask, factRows, filterEntries, groupDays, hasStory, isFutureDay, kindName, pageDays, tagNamesByTask, taskDays, usedTags,
    mountWorklogForm:form.mountWorklogForm, taskEditor:form.taskEditor,
  });
}

test('쓰기 폼 칸으로 work.log_task에 보낼 p_task를 만든다', () => {
  const payload = taskPayload({title:'  작업일지 폼 ', log_date:'2026-12-29', result:' 폼을 붙였다 ', epic:'작업일지',
    tags:'웹, 작업일지, 웹', lesson:'', better_ask:'다음엔', request:'웹에서 직접 쓴다'}, {suffix:'ab12cd'});
  assert.deepEqual(payload, {
    key:'web-2026-12-29-작업일지-폼-ab12cd', title:'작업일지 폼', log_date:'2026-12-29', result:'폼을 붙였다',
    epic:'작업일지', tags:['웹', '작업일지'], better_ask:'다음엔', requests:[{said_on:'2026-12-29', quote:'웹에서 직접 쓴다'}],
  });
  assert.equal(taskPayload({title:'', result:'결과'}), null);
  assert.equal(taskPayload({title:'제목', result:'  '}), null);
  // 날짜를 비워 두면 한국 날짜 기준 오늘
  assert.equal(taskPayload({title:'제목', result:'결과', log_date:''}, {now:new Date('2026-12-29T15:30:00Z'), suffix:'s'}).log_date, '2026-12-30');
  assert.equal(kstDay(new Date('2026-12-29T15:30:00Z')), '2026-12-30');
  // 제목이 글자·숫자 없이 기호뿐이면 task로
  assert.equal(taskKey('!!!', '2026-12-30', 'abc123'), 'web-2026-12-30-task-abc123');
  assert.match(keySuffix(), /^[0-9a-z]{6}$/);
});

test('쓰기 버튼과 상세 팝업의 태그·에픽 편집은 write·manage에만 보이고 read에는 없다', async () => {
  const task = {id:'t-1', number:7, writer:'pickle', title:'작업일지', recorded_at:'2026-12-30T00:00:00Z',
    epic:{name:'작업일지'}, log_entry:[{log_date:'2026-12-30', result:'했다', lesson:null, better_ask:null}], request:[], fact:[]};
  for (const [access, expected] of [['read', false], ['write', true], ['manage', true], [null, false]]) {
    const screenNotice = notice(), made = popups();
    const form = loadForm(made.popup);
    const {mountWorklog} = loadScreen({form, popup:made.popup, screenNotice});
    const {client} = makeClient({writers:[{key:'pickle', name:'피클'}], task, epics:[{id:'e1', name:'작업일지', task:[{count:1}]}]});
    const view = mountWorklog({client, label:'작업일지', params:new URLSearchParams('task=7'), access});
    await settle();
    const writeButtons = findAll(view.element, node => node.tag === 'button' && node.attrs['aria-label'] === '작업일지 쓰기');
    assert.equal(writeButtons.length, expected ? 1 : 0, '쓰기 버튼 ' + String(access));
    const sheet = made.list.find(box => box.options.wide && !box.options.title);
    assert.ok(sheet?.opened, '상세 팝업이 열렸어요');
    const editors = sheet.body.children.filter(child => child.className === 'worklog-edit');
    assert.equal(editors.length, expected ? 1 : 0, '편집 칸 ' + String(access));
  }
});

test('쓰기 폼은 work.log_task를 부르고 성공하면 목록을 다시 읽은 뒤 안내한다', async () => {
  const formNotice = notice(), made = popups();
  const form = loadForm(made.popup);
  const {client, calls} = makeClient({
    epics:[{id:'e1', name:'작업일지', task:[{count:1}]}],
    rpc:{log_task:{data:{id:'t-1', number:42, created:true}, error:null}},
  });
  let saved = null;
  const write = form.mountWorklogForm({client, notice:formNotice, onSaved:async data => { saved = data; return true; }});
  write.open();
  await settle();
  const box = made.list.at(-1);
  const control = label => findAll(box.body, node => node.attrs['aria-label'] === label)[0];
  control('제목').value = '작업일지 폼';
  control('날짜').value = '2026-12-29';
  control('결과 한 줄').value = '폼을 붙였다';
  control('에픽').value = '작업일지';
  control('#태그').value = '웹, 작업일지';
  control('배울 것').value = '닫을 때 비운다';
  control('다음에는 이렇게').value = '';
  control('요구사항').value = '웹에서 직접 쓴다';
  box.options.onSubmit();
  await settle();

  assert.equal(calls.length, 1);
  assert.equal(calls[0].fn, 'log_task');
  const sent = calls[0].args.p_task;
  assert.equal(sent.title, '작업일지 폼');
  assert.equal(sent.log_date, '2026-12-29');
  assert.equal(sent.result, '폼을 붙였다');
  assert.equal(sent.epic, '작업일지');
  assert.deepEqual(sent.tags, ['웹', '작업일지']);
  assert.equal(sent.lesson, '닫을 때 비운다');
  assert.equal(sent.better_ask, undefined);
  assert.deepEqual(sent.requests, [{said_on:'2026-12-29', quote:'웹에서 직접 쓴다'}]);
  assert.match(sent.key, /^web-2026-12-29-작업일지-폼-[0-9a-z]{6}$/);
  assert.equal(box.closed, 1);
  assert.equal(saved?.number, 42);
  assert.deepEqual(formNotice.calls.ok, ['#42 작업일지를 적었어요.']);
});

test('쓰기 폼은 제목·결과가 비면 보내지 않고, 권한 오류는 화면의 말로 알린다', async () => {
  const formNotice = notice(), made = popups();
  const form = loadForm(made.popup);
  const {client, calls} = makeClient({rpc:{log_task:{data:null, error:{code:'42501', message:'Not authorized'}}}});
  const write = form.mountWorklogForm({client, notice:formNotice, onSaved:async () => true});
  write.open();
  await settle();
  const box = made.list.at(-1);
  const control = label => findAll(box.body, node => node.attrs['aria-label'] === label)[0];

  box.options.onSubmit();
  await settle();
  assert.equal(calls.length, 0);
  assert.equal(formNotice.calls.bad.at(-1), '제목을 적어 주세요.');

  control('제목').value = '제목';
  box.options.onSubmit();
  await settle();
  assert.equal(calls.length, 0);
  assert.equal(formNotice.calls.bad.at(-1), '결과 한 줄을 적어 주세요.');

  control('결과 한 줄').value = '결과';
  box.options.onSubmit();
  await settle();
  assert.equal(calls.length, 1);
  assert.equal(formNotice.calls.bad.at(-1), '이 계정에는 작업일지 권한이 없어요.');
  assert.equal(box.closed, 0);
});

test('상세 팝업 편집은 에픽 바꾸기와 태그 떼기·붙이기를 각각의 함수로 보낸다', async () => {
  const formNotice = notice(), made = popups();
  const form = loadForm(made.popup);
  const {client, calls} = makeClient({
    epics:[{id:'e1', name:'작업일지', task:[{count:1}]}, {id:'e2', name:'뷰어', task:[{count:0}]}],
    tags:[{id:'g1', name:'웹'}, {id:'g2', name:'작업일지'}],
    taskTags:[{tag_id:'g1'}],
    rpc:{set_task_epic:{data:null, error:null}, set_task_tags:args => ({data:{tags:args.p_names}, error:null})},
  });
  let changes = 0;
  const task = {id:'t-1', number:7, epic:{name:'작업일지'}};
  const editor = form.taskEditor(task, {client, notice:formNotice, onChange:() => { changes++; }});
  await settle();

  const epicPick = findAll(editor.element, node => node.tag === 'select')[0];
  assert.equal(epicPick.value, 'e1');
  const remove = findAll(editor.element, node => node.tag === 'button' && node.attrs['aria-label'] === '웹 태그 빼기')[0];
  assert.ok(remove, '붙은 태그의 빼기 단추가 있어요');

  epicPick.value = 'e2';
  epicPick.handlers.change();
  await settle();
  assert.deepEqual(plain(calls.at(-1)), {fn:'set_task_epic', args:{p_task:'t-1', p_epic:'e2'}});
  assert.equal(task.epic.name, '뷰어');

  remove.handlers.click();
  await settle();
  assert.deepEqual(plain(calls.at(-1)), {fn:'set_task_tags', args:{p_task:'t-1', p_names:[]}});

  const input = findAll(editor.element, node => node.attrs['aria-label'] === '태그 추가')[0];
  input.value = '새태그';
  const add = findAll(editor.element, node => node.tag === 'button' && node.textContent === '추가')[0];
  add.handlers.click();
  await settle();
  assert.deepEqual(plain(calls.at(-1)), {fn:'set_task_tags', args:{p_task:'t-1', p_names:['새태그']}});
  assert.equal(changes, 3);
});

test('웹 편집 함수는 작업일지에 쓸 수 있는 계정만 부를 수 있다', async () => {
  const sql = await readFile(new URL('../supabase/migrations/20261230014037_worklog_web_edit.sql', import.meta.url), 'utf8');
  assert.match(sql, /create function work\.set_task_epic\(p_task uuid, p_epic uuid default null\)/);
  assert.match(sql, /create function work\.set_task_tags\(p_task uuid, p_names text\[\] default '\{\}'\)/);
  assert.equal((sql.match(/public\.workspace_owner\('worklog', 'write'\) is null/g) ?? []).length, 2);
  assert.match(sql, /revoke execute on function work\.set_task_epic\(uuid, uuid\), work\.set_task_tags\(uuid, text\[\]\) from public, anon;/);
  assert.match(sql, /grant execute on function work\.set_task_epic\(uuid, uuid\), work\.set_task_tags\(uuid, text\[\]\) to authenticated, service_role;/);
});
