// 프로덕트 카테고리의 이름. 표준 분류의 이름과 갈래는 기록 DB의 창구가 주고, 직접 고친 이름은 표 purchase.product_categories(한 줄 = 카테고리 하나)에 적는다.
// 프로덕트에 적힌 값(key)은 규칙도 쓰므로 여기서 만들거나 지우지 않는다.
import {categoryTree} from './category-tree.js';
import {categoryIndex, categoryRows, searchCategories} from './category-search.js';
import {createApi} from './purchases-api.js';
import {connect, countByCategory} from './purchases-model.js';

// 카테고리의 이름과 갈래(category-tree.js)와, 관리 창(design/name-list.js)에 넣을 탭 names.
// used(): 쓰는 카테고리마다 프로덕트 수 {counts:Map, categories:창구가 준 이름}(약속도 된다). onChange(): 창에서 바꾼 뒤
export function productCategories(client, {used, onChange} = {}) {
  const tree = categoryTree();
  let counts = null;
  const table = () => client.schema('purchase').from('product_categories');
  async function read() {
    const [{data, error}, made] = await Promise.all([table().select('key,name').order('position').order('name'), client.schema('purchase').from('custom_category').select('category,name,parent')]);
    if (error ?? made.error) throw error ?? made.error;
    tree.setNames(data);
    tree.setOwn(made.data ?? []);
  }
  const names = {
    value:'product', label:'프로덕트 카테고리', word:'카테고리', unit:'개', maxLength:40,
    // 표준 분류의 원본 이름은 바꾸지 않으므로 관리 창에 올리지 않는다
    items:() => counts && [...counts].filter(([key]) => !tree.isStandard(key)).map(([key, count]) => ({id:key, name:tree.text(key), count})).sort((a, b) => tree.order(a.id, b.id)),
    async read() {
      const [found] = await Promise.all([used(), read()]);
      tree.take(found.categories);
      counts = found.counts;
    },
    async reload() { await read(); onChange?.(); },
    // 처음 고치는 이름이면 줄이 아직 없다
    rename:(key, name) => (tree.hasName(key) ? table().update({name}).eq('key', key) : table().insert({key, name})).select('key'),
  };
  // 이름 찾기는 화면 안의 목록에서 한다(category-search.js). 표준 분류는 같이 배포한 파일, 직접 만든 것은 원본 표. 읽지 못하면 창구가 찾는다
  let standard = null, index = null, building = null;
  const build = () => building ??= (async () => {
    const rows = standard ?? await fetch(new URL('./category-index.json', import.meta.url)).then(response => response.ok ? response.json() : null);
    if (!Array.isArray(rows)) throw new Error();
    standard = rows;
    const {data, error} = await client.schema('purchase').from('custom_category').select('category,name,parent');
    if (error) throw error;
    return index = categoryIndex(standard, data ?? []);
  })().catch(() => { building = null; return null; });
  // 무엇을 적은 뒤에는 직접 만든 것이 바뀌었을 수 있어 다음에 다시 만든다
  const changed = () => { index = building = null; };
  // 이름으로 카테고리 찾기. 찾은 key를 보일 순서대로 준다. leaf: 마지막 층만
  async function find(call, name, leaf = false) {
    const local = index ?? await build();
    if (local) {
      const keys = searchCategories(local, name, {leaf});
      tree.take(categoryRows(local, keys));
      return keys;
    }
    const {found, categories} = await call('categories', {name, ...leaf ? {leaf} : {}});
    tree.take(categories);
    return found;
  }
  // 쓰는 값의 이름과 위 갈래를 같이 배포한 파일에서도 채운다(분류 편집기가 위 갈래를 따라 내려간다)
  async function known(keys) {
    const local = index ?? await build();
    if (local) tree.take(categoryRows(local, keys));
  }
  // 직접 만든 것의 이름은 원본(custom_category)을 고친다. 전에 덮어쓴 줄이 있으면 화면이 그것을 먼저 보이므로 같이 맞춘다
  async function renameOwn(key, name) {
    const {error} = await client.schema('purchase').from('custom_category').update({name}).eq('category', key).select('category').single();
    if (error) throw error;
    if (tree.hasName(key)) { const over = await names.rename(key, name); if (over.error) throw over.error; }
    changed();
    await read();
  }
  // warm(): 첫 글자를 치기 전에 목록을 만들어 둔다. ready(): 만들어져 있어 기다릴 것이 없다
  return {...tree, names, read, find, known, renameOwn, changed, warm:() => void build(), ready:() => Boolean(index)};
}

// 구매 화면이 아닌 곳에서 쓰는 카테고리 세기: 기록 DB에서 한 번만 읽는다
export function usedCategories(client, signal) {
  let found;
  return () => found ??= createApi(client, signal)('read').then(state => ({counts:countByCategory(connect(state)), categories:state.categories}), error => { found = null; throw error; });
}
