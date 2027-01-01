// 분류 편집기의 목록들. 목록 하나가 탭 하나이고, 저장은 각 표에 이미 있는 기능을 그대로 쓴다.
// 여기만 있는 것: 표준 카테고리의 갈래 보기, 직접 만든 카테고리 전부, 트래커 카테고리, '한 일' 종류, 대상 이름.
import {button, el} from '../../design/ui.js';
import {postCategories} from '../../shared/taxonomy/categories.js';
import {postTags} from '../../shared/taxonomy/tags.js';
import {workEpics} from '../../shared/taxonomy/epics.js';
import {clipboardCategoryNames} from '../../shared/taxonomy/clipboard.js';
import {productCategories, usedCategories} from '../../shared/purchase/product-categories.js';
import {STEP} from '../../shared/purchase/category-tree.js';

const PAGE = 1000;
const count = (number, unit) => number.toLocaleString('ko-KR') + unit;

// 표의 줄을 끝까지 읽는다. query()는 차례가 정해진 select
export async function readAll(query) {
  const rows = [];
  for (let from = 0; ; from += PAGE) {
    const {data, error} = await query().range(from, from + PAGE - 1).abortSignal(AbortSignal.timeout(15000));
    if (error) throw error;
    rows.push(...data);
    if (data.length < PAGE) return rows;
  }
}

// 저장 요청 모양(abortSignal)에 맞춘다
const refuse = code => ({abortSignal:async () => ({error:{code}})});
const run = work => ({abortSignal:() => work().then(() => ({}), error => ({error}))});

// 처음 읽기 전에는 items()가 null이라 '불러오는 중'으로 보인다
export function lazy(list) {
  let done = false;
  return {...list,
    async read(draw) { await list.read(draw); done = true; },
    async reload() { await list.reload(); done = true; },
    items:() => done ? list.items() : null,
  };
}

const total = list => () => count(list.items()?.length ?? 0, '개');

// 클립보드 분류. 수는 휴지통에 없는 항목
function clipboardList(client) {
  let list = [];
  async function read() {
    const [categories, insights] = await Promise.all([
      readAll(() => client.schema('clipboard').from('categories').select('id,key,name,created_at').order('position', {nullsFirst:false}).order('created_at').order('id')),
      readAll(() => client.schema('clipboard').from('item_insights').select('clipboard_item_id,category,items!inner(deleted_at)').is('items.deleted_at', null).order('clipboard_item_id')),
    ]);
    list = categories.map(({id, key, name}) => ({id, name, count:insights.filter(row => row.category === key).length}));
  }
  return {...clipboardCategoryNames(client), unit:'개', read, reload:read, items:() => list};
}

// 트래커 카테고리는 이름만 고친다. 만들기와 보관은 트래커 화면에 있다
function trackerList(client) {
  let list = [];
  const tracker = () => client.schema('tracker');
  async function read() {
    const [categories, trackers] = await Promise.all([
      readAll(() => tracker().from('categories').select('id,tracker_id,name,entries(count)').order('name').order('id')),
      readAll(() => tracker().from('trackers').select('id,name').order('id')),
    ]);
    const owners = new Map(trackers.map(({id, name}) => [id, name]));
    list = categories.map(({id, tracker_id, name, entries}) => ({id, name, note:[owners.get(tracker_id), count(entries?.[0]?.count ?? 0, '번')].filter(Boolean).join(' · ')}));
  }
  return {word:'카테고리', maxLength:40, read, reload:read, items:() => list,
    rename:(id, name) => tracker().from('categories').update({name}).eq('id', id).select('id')};
}

// '한 일'의 종류(life.fact.type). 값은 DB의 제약에 정해져 있어 이름은 보기만 한다
export const FACT_TYPES = {
  born:'태어남', move_in:'이사 들어감', move_out:'이사 나감', stay:'머묾', travel:'이동', start:'시작', pause:'쉼', resume:'다시 함', end:'끝남',
  apply:'지원·접수', take_exam:'응시', result:'결과 나옴', acquire:'자격·면허 취득', receive:'통지·증명서 받음', sign:'계약', participate:'참여',
  take_on:'역할 맡음', decide:'결정', ask:'요청·제안', present:'발표', study:'공부·연습', research:'조사', review:'검토', collect:'수집',
  write:'글쓰기', publish:'발행·배포', create:'만들기', set_up:'설치', change:'고침·바꿈', buy:'구매', consume:'먹기·보기', exercise:'운동',
};
function factTypeList(client) {
  let list = [];
  async function read() {
    const rows = await readAll(() => client.schema('life').from('fact').select('fact_id,type').order('fact_id'));
    const counts = new Map(Object.keys(FACT_TYPES).map(type => [type, 0]));
    for (const {type} of rows) if (type) counts.set(type, (counts.get(type) ?? 0) + 1);
    list = [...counts].map(([type, number]) => ({id:type, name:FACT_TYPES[type] ?? type, count:number}))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'ko'));
  }
  return {word:'종류', unit:'건', search:true, read, reload:read, items:() => list};
}

// 대상 이름(life.object). 기록이나 아래 이름이 있으면 지우지 않는다
function objectList(client) {
  let list = [];
  const table = () => client.schema('life').from('object');
  async function read() {
    const [objects, facts] = await Promise.all([
      readAll(() => table().select('object_id,name,parent_object_id').order('object_id')),
      readAll(() => client.schema('life').from('fact').select('fact_id,object_id').order('fact_id')),
    ]);
    const names = new Map(objects.map(one => [one.object_id, one.name]));
    const used = new Map(), parents = new Set(objects.map(one => one.parent_object_id));
    for (const {object_id} of facts) used.set(object_id, (used.get(object_id) ?? 0) + 1);
    list = objects.map(({object_id, name, parent_object_id}) => {
      const number = used.get(object_id) ?? 0, above = names.get(parent_object_id);
      return {id:String(object_id), name, count:number, kept:number > 0 || parents.has(object_id),
        note:[above && '상위 ' + above, count(number, '건')].filter(Boolean).join(' · ')};
    }).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'ko'));
  }
  return {word:'대상', search:true, read, reload:read, items:() => list,
    rename:(id, name) => table().update({name}).eq('object_id', id).select('object_id'),
    locked:one => one.kept ? '지울 수 없음' : '',
    remove:id => table().delete().eq('object_id', id).select('object_id'),
    askRemove:one => `'${one.name}' 대상을 지울까요?`};
}

// 표준 카테고리(갈래로 내려가며 본다)와 직접 만든 카테고리. 수는 프로덕트 수
function productLists(client, signal, redraw) {
  const used = usedCategories(client, signal);
  const categories = productCategories(client, {used});
  let counts = new Map(), own = [], totals = new Map(), at = null;
  const parentOf = key => categories.above(key)[1] ?? null;
  async function read() {
    const [found] = await Promise.all([used(), categories.read()]);
    categories.take(found.categories);
    counts = found.counts;
    await categories.known([...counts.keys()]);
    own = await readAll(() => client.schema('purchase').from('custom_category').select('category').order('category'));
    totals = new Map();
    for (const [key, number] of counts) if (categories.isStandard(key))
      for (const node of categories.above(key)) totals.set(node, (totals.get(node) ?? 0) + number);
  }
  const reload = () => read();
  const row = (key, note) => ({id:key, name:categories.text(key), count:totals.get(key) ?? 0, note});
  const byCount = (a, b) => b.count - a.count || categories.order(a.id, b.id);
  const rename = (key, name) => categories.taken(key, name) ? refuse('23505') : categories.names.rename(key, name);

  function go(key) { at = key; redraw(); }
  const standard = {
    value:'standard', label:'표준 카테고리', word:'카테고리', maxLength:40, search:true, read, reload, rename,
    items:() => [...totals.keys()].filter(key => parentOf(key) === at).map(key => row(key, count(totals.get(key), '개'))).sort(byCount),
    // 찾을 때는 갈래와 상관없이 쓰는 것 전부에서. 이름 옆에 위 갈래를 적는다
    find:term => [...totals.keys()].filter(key => categories.text(key).replace(/\s/g, '').toLowerCase().includes(term))
      .map(key => row(key, [categories.trail(key).slice(0, -1).join(STEP), count(totals.get(key), '개')].filter(Boolean).join(' · '))).sort(byCount),
    locked:() => '지울 수 없음',
    extra:key => {
      const element = button('아래', {small:true, onClick:() => go(key)});
      return {element, sync(one) {
        element.hidden = ![...totals.keys()].some(child => parentOf(child) === one.id);
        element.setAttribute('aria-label', one.name + ' 아래 갈래 보기');
      }};
    },
    head() {
      if (!at) return null;
      const path = el('nav', null, 'taxonomy-path');
      path.setAttribute('aria-label', '표준 카테고리 갈래');
      path.append(button('맨 위', {small:true, onClick:() => go(null)}),
        ...categories.above(at).reverse().map(key => button(categories.text(key), {small:true, onClick:() => go(key)})));
      path.lastElementChild.setAttribute('aria-current', 'true');
      return path;
    },
    total:() => '쓰는 것 ' + count(totals.size ? [...counts.keys()].filter(key => categories.isStandard(key)).length : 0, '개'),
  };
  const custom = {
    value:'custom', label:'직접 만든 카테고리', word:'카테고리', maxLength:40, search:true, read, reload,
    items:() => own.map(({category}) => ({id:category, name:categories.text(category), count:counts.get(category) ?? 0, note:count(counts.get(category) ?? 0, '개')})).sort(byCount),
    rename:(key, name) => categories.taken(key, name) ? refuse('23505') : run(() => categories.renameOwn(key, name)),
  };
  return {standard, custom};
}

// 분류 편집기의 탭. redraw(): 화면 안에서 갈래를 옮긴 뒤 다시 그리기
export function taxonomyLists(client, {signal, redraw}) {
  const posts = postCategories(client), tags = postTags(client), epics = workEpics(client);
  const {standard, custom} = productLists(client, signal, redraw);
  const clipboard = clipboardList(client), tracker = trackerList(client), types = factTypeList(client), objects = objectList(client);
  const lists = [
    {...tags.names, search:true, source:'hojin-apps public.tag'},
    {...posts.names, source:'hojin-apps blog.categories'},
    {...epics.names, source:'hojin-apps work.epic'},
    {...standard, source:'hojin-dw rules.product_category · 화면 이름은 hojin-apps purchase.product_categories'},
    {...custom, source:'hojin-apps purchase.custom_category'},
    {...clipboard, value:'clipboard', label:'클립보드 분류', source:'hojin-apps clipboard.categories'},
    {...tracker, value:'tracker', label:'트래커 카테고리', source:'hojin-apps tracker.categories'},
    {...types, value:'fact-type', label:"'한 일' 종류", source:'hojin-apps life.fact의 type 칸(값은 제약에 정해 둠)'},
    {...objects, value:'object', label:'대상 이름', source:'hojin-apps life.object'},
  ];
  return lists.map(list => {
    const ready = lazy(list);
    return {...ready, total:list.total ?? total(ready)};
  });
}
