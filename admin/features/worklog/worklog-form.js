// 작업일지 쓰기 폼과 상세 팝업의 태그·에픽 편집. worklog.js는 여기서 만든 것을 끼우기만 한다(병렬 작업 #220과 겹침을 줄이려고).
// 쓰기는 MCP와 같은 work.log_task를 부르고, 태그 떼기·에픽 바꾸기는 work.set_task_tags, work.set_task_epic을 부른다.
import { button, el, field } from '../../design/ui.js';
import { popup } from '../../design/popup.js';
import { parseTags, tagLimitMessage, validTags } from '../../shared/taxonomy/draft-taxonomy.js';
import { replaceTag, sameTag } from '../../shared/taxonomy/tags.js';
import { workEpics } from '../../shared/taxonomy/epics.js';
import { keySuffix, taskPayload, todayKst } from './worklog-logic.js';

// DB가 한국어로 이유를 말한 오류(22023, PT404)는 그대로 보여 주고, 권한(42501)과 그 밖의 오류는 화면의 말로 바꾼다
const problem = (error, fallback = '저장하지 못했어요. 다시 해 주세요.') =>
  error?.code === '42501' ? '이 계정에는 작업일지 권한이 없어요.'
    : ['22023', 'PT404'].includes(error?.code) && /[가-힣]/.test(error?.message ?? '') ? error.message : fallback;

// 고르는 칸의 목록을 바꾼다. 고른 값이 목록에 있으면 그대로 남긴다
function fillPick(select, choices, value) {
  select.replaceChildren(...choices.map(([key, text]) => {
    const option = el('option', text);
    option.value = key;
    return option;
  }));
  select.value = value ?? '';
}

// 상세 팝업의 태그·에픽 편집 칸. 쓰기 권한(canWrite)이 있는 계정에만 화면이 만든다.
// onChange(): 저장한 뒤. 목록의 에픽 표시를 새로 읽게 한다
export function taskEditor(task, {client, notice, onChange}) {
  const work = () => client.schema('work');
  const epics = workEpics(client);
  let tagNames = [], busy = false, gone = false;
  const box = el('div', null, 'worklog-edit');

  const epicPick = el('select', null, 'control ui-pick');
  epicPick.setAttribute('aria-label', '에픽');
  fillPick(epicPick, [['', '에픽 없음']], '');
  epicPick.addEventListener('change', () => void saveEpic());
  box.append(field('에픽', epicPick));

  const chips = el('div', null, 'worklog-tags');
  const tagInput = el('input', null, 'control worklog-tag-input');
  tagInput.type = 'text';
  tagInput.maxLength = 40;
  tagInput.placeholder = '태그 추가';
  tagInput.setAttribute('aria-label', '태그 추가');
  tagInput.addEventListener('keydown', event => {
    if (event.key !== 'Enter' || event.isComposing) return;
    event.preventDefault();
    void addTags();
  });
  const tagAdd = button('추가', {small:true, onClick:() => void addTags()});
  const tagLine = el('div', null, 'worklog-tag-add');
  tagLine.append(tagInput, tagAdd);
  const tagsBox = el('div', null, 'worklog-tag-edit');
  tagsBox.append(chips, tagLine);
  box.append(field('#태그', tagsBox));

  function drawTags() {
    chips.replaceChildren(...tagNames.map(name => {
      const chip = el('span', null, 'ui-tag worklog-tag-chip');
      chip.append(el('span', name));
      const remove = el('button', '×', 'worklog-tag-remove');
      remove.type = 'button';
      remove.setAttribute('aria-label', name + ' 태그 빼기');
      remove.addEventListener('click', () => void saveTags(replaceTag(tagNames, name, null)));
      chip.append(remove);
      return chip;
    }));
  }

  // 바뀐 결과를 안내한다. onChange()가 목록을 다시 읽어 Promise를 돌려주면 다 읽은 뒤에 띄운다(읽기는 성공하면 앞 안내를 지우므로)
  async function announce(message) {
    const listed = await onChange?.();
    if (!gone && listed !== false) notice.ok(message);
  }

  async function saveEpic() {
    if (busy) return;
    const next = epicPick.value || null;
    const before = task.epic?.id ?? null;
    if (next === before) return;
    busy = true;
    let answer;
    try { answer = await work().rpc('set_task_epic', {p_task:task.id, p_epic:next}); } catch (error) { answer = {error}; }
    busy = false;
    if (gone) return;
    if (answer.error) {
      epicPick.value = before ?? '';
      notice.bad(problem(answer.error));
      return;
    }
    task.epic = next ? {id:next, name:epics.list.find(epic => epic.id === next)?.name ?? null} : null;
    await announce('에픽을 바꿨어요.');
  }

  async function saveTags(next) {
    if (busy) return false;
    busy = true;
    let answer;
    try { answer = await work().rpc('set_task_tags', {p_task:task.id, p_names:next}); } catch (error) { answer = {error}; }
    busy = false;
    if (gone) return false;
    if (answer.error) { notice.bad(problem(answer.error)); return false; }
    tagNames = Array.isArray(answer.data?.tags) ? answer.data.tags : next;
    drawTags();
    await announce('태그를 바꿨어요.');
    return true;
  }

  async function addTags() {
    const added = parseTags(tagInput.value);
    if (!added.length) return;
    const next = [...tagNames];
    for (const tag of added) if (!next.some(one => sameTag(one, tag))) next.push(tag);
    if (next.length === tagNames.length) { tagInput.value = ''; return; }
    if (!validTags(next)) { notice.bad(tagLimitMessage); return; }
    if (await saveTags(next)) tagInput.value = '';
  }

  // 에픽과 지금 붙은 태그를 읽어 칸을 채운다
  async function load() {
    try {
      await epics.read();
      if (gone) return;
      const matched = task.epic ? epics.list.find(epic => sameTag(epic.name, task.epic.name)) ?? null : null;
      task.epic = matched ? {id:matched.id, name:matched.name} : null;
      fillPick(epicPick, [['', '에픽 없음'], ...epics.list.map(epic => [epic.id, epic.name])], task.epic?.id);
    } catch { if (!gone) notice.bad('에픽을 불러오지 못했어요.'); }
    try {
      const [links, all] = await Promise.all([
        work().from('task_tag').select('tag_id').eq('task_id', task.id),
        work().from('tags').select('id,name'),
      ]);
      if (gone) return;
      if (links.error || all.error) throw Error();
      const names = new Map(all.data.map(tag => [tag.id, tag.name]));
      tagNames = links.data.map(link => names.get(link.tag_id)).filter(Boolean).sort((a, b) => a.localeCompare(b, 'ko'));
      drawTags();
    } catch { if (!gone) notice.bad('태그를 불러오지 못했어요.'); }
  }

  void load();
  return {element:box, dispose() { gone = true; }};
}

// 작업일지 쓰기 폼. 열 때마다 빈 칸으로 시작한다. 제목·날짜·결과 한 줄은 꼭, 나머지는 선택
// onSaved(저장 결과): 저장 뒤 목록을 다시 읽는다. false를 돌려주면 목록을 못 읽은 것이니 성공 안내를 띄우지 않는다
export function mountWorklogForm({client, notice, onSaved}) {
  const epics = workEpics(client);
  let epicList = [], before = '', saving = false;

  const title = el('input', null, 'control');
  title.maxLength = 200;
  title.placeholder = '어떤 일이었나요';
  title.setAttribute('aria-label', '제목');
  const date = el('input', null, 'control');
  date.type = 'date';
  date.setAttribute('aria-label', '날짜');
  const result = el('input', null, 'control');
  result.maxLength = 500;
  result.placeholder = '한 줄로 남기는 결과';
  result.setAttribute('aria-label', '결과 한 줄');
  const epic = el('select', null, 'control ui-pick');
  epic.setAttribute('aria-label', '에픽');
  const tags = el('input', null, 'control');
  tags.placeholder = '쉼표로 구분 (예: 작업일지, 웹)';
  tags.setAttribute('aria-label', '#태그');
  const lesson = el('textarea', null, 'control');
  lesson.rows = 2;
  lesson.setAttribute('aria-label', '배울 것');
  const better = el('textarea', null, 'control');
  better.rows = 2;
  better.setAttribute('aria-label', '다음에는 이렇게');
  const request = el('textarea', null, 'control');
  request.rows = 3;
  request.setAttribute('aria-label', '요구사항');

  const values = () => ({title:title.value, log_date:date.value, result:result.value, epic:epic.value,
    tags:tags.value, lesson:lesson.value, better_ask:better.value, request:request.value});
  const snapshot = () => JSON.stringify(values());
  const changed = () => snapshot() !== before;

  const box = popup({title:'작업일지 쓰기', wide:true, changed, onSubmit:() => void save(), onClose:() => notice.clear('bad')});
  box.body.append(
    field('제목', title), field('날짜', date), field('결과 한 줄', result),
    field('에픽 (선택)', epic), field('#태그 (선택)', tags),
    field('배울 것 (선택)', lesson), field('다음에는 이렇게 (선택)', better), field('요구사항 (선택)', request),
  );
  box.foot.append(button('취소', {onClick:box.requestClose}), button('저장', {primary:true, submit:true}));

  // log_task의 epic 칸은 에픽 이름을 받는다
  function drawEpics() { fillPick(epic, [['', '에픽 없음'], ...epicList.map(one => [one.name, one.name])], epic.value); }

  function reset() {
    title.value = '';
    date.value = todayKst();
    result.value = '';
    epic.value = '';
    tags.value = '';
    lesson.value = '';
    better.value = '';
    request.value = '';
  }

  async function save() {
    if (saving) return;
    const fields = values();
    if (!String(fields.title ?? '').trim()) { notice.bad('제목을 적어 주세요.'); title.focus(); return; }
    if (!String(fields.result ?? '').trim()) { notice.bad('결과 한 줄을 적어 주세요.'); result.focus(); return; }
    if (!validTags(parseTags(fields.tags))) { notice.bad(tagLimitMessage); tags.focus(); return; }
    const payload = taskPayload(fields, {now:new Date(), suffix:keySuffix()});
    if (!payload) return;
    saving = true;
    box.setBusy(true);
    let outcome = null, failure = null;
    try {
      const {data, error} = await client.schema('work').rpc('log_task', {p_task:payload}).abortSignal(AbortSignal.timeout(15000));
      if (error) failure = error; else outcome = data;
    } catch (error) { failure = error; }
    saving = false;
    box.setBusy(false);
    if (failure) { notice.bad(problem(failure, '작업일지를 적지 못했어요. 다시 해 주세요.')); return; }
    before = snapshot();
    box.close();
    const listed = await onSaved?.(outcome);
    if (listed !== false) notice.ok(`#${outcome?.number ?? ''} 작업일지를 적었어요.`);
  }

  function open() {
    reset();
    drawEpics();
    before = snapshot();
    box.open(title);
    void epics.read().then(() => { epicList = epics.list; drawEpics(); }, () => {});
  }

  return {element:box.element, open, close:() => box.close(), dispose() { box.close(); }};
}
