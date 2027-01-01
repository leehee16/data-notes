// 프로덕트 카테고리의 이름. 표준 분류의 이름과 갈래는 기록 DB의 창구가 주고, 직접 고친 이름은 표 purchase.product_categories(한 줄 = 카테고리 하나)에 적는다.
// 카테고리는 위 갈래 없이 여기서 만들고(add_category), 담긴 것이 없으면 지운다(remove_category).
import {categoryTree, isCustom} from './category-tree.js';
import {categoryIndex, categoryRows, searchCategories} from './category-search.js';
import {createApi} from './purchases-api.js';
import {connect, countByCategory} from './purchases-model.js';

// 카테고리의 이름과 갈래(category-tree.js)와, 관리 창(design/name-list.js)에 넣을 탭 names.
// used(): 쓰는 카테고리마다 프로덕트 수 {counts:Map, categories:창구가 준 이름}(약속도 된다). onChange(): 창에서 바꾼 뒤
export function productCategories(client, {used, onChange} = {}) {
  const tree = categoryTree();
  let counts = null, mine = [];
  const table = () => client.schema('purchase').from('product_categories');
  async function read() {
    const [{data, error}, made] = await Promise.all([table().select('key,name').order('position').order('name'), client.schema('purchase').from('custom_category').select('category,name,parent')]);
    if (error ?? made.error) throw error ?? made.error;
    tree.setNames(data);
    tree.setOwn(made.data ?? []);
    mine = (made.data ?? []).map(row => row.category);
  }
  // 만들거나 지운 뒤에는 이름 찾기 목록을 다시 만든다
  const write = (name, args) => ({abortSignal:signal => client.schema('purchase').rpc(name, args).abortSignal(signal).then(result => { if (!result.error) changed(); return result; })});
  const override = (key, name) => (tree.hasName(key) ? table().update({name}).eq('key', key) : table().insert({key, name})).select('key');
  const names = {
    value:'product', label:'프로덕트 카테고리', word:'카테고리', unit:'개', maxLength:40,
    // 표준 분류의 원본 이름은 바꾸지 않으므로 관리 창에 올리지 않는다
    // 직접 만든 것은 담긴 것이 없어도 보인다(지울 수 있게)
    items:() => counts && [...new Set([...mine, ...counts.keys()])].filter(key => !tree.isStandard(key)).map(key => ({id:key, name:tree.text(key), count:counts.get(key) ?? 0})).sort((a, b) => tree.order(a.id, b.id)),
    async read() {
      const [found] = await Promise.all([used(), read()]);
      tree.take(found.categories);
      counts = found.counts;
    },
    async reload() { await read(); onChange?.(); },
    add:name => write('add_category', {p_name:name}),
    remove:key => write('remove_category', {p_category:key}),
    locked:one => one.count || !tree.isLeaf(one.id) ? '지울 수 없음' : '',
    askRemove:({name}) => `'${name}' 카테고리를 지울까요?`,
    // 직접 만든 것은 원본을 고친다(덮어쓰는 표는 my-번호를 받지 않는다). 그 밖의 것은 처음 고치는 이름이면 줄이 아직 없다
    rename:(key, name) => isCustom(key) ? {abortSignal:() => tree.taken(key, name) ? Promise.resolve({error:{code:'23505'}}) : renameOwn(key, name).then(() => ({}), error => ({error}))}
      : override(key, name),
  };
  // 이름 찾기는 화면 안의 목록에서 한다(category-search.js). 카테고리는 원본 표 custom_category 의 것뿐이다. 읽지 못하면 창구가 찾는다
  let index = null, building = null;
  const build = () => building ??= (async () => {
    const {data, error} = await client.schema('purchase').from('custom_category').select('category,name,parent');
    if (error) throw error;
    return index = categoryIndex([], data ?? []);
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
  // 직접 만든 것의 이름은 원본(custom_category)을 고친다. 전에 덮어쓴 줄이 있으면 화면이 그것을 먼저 보이므로 같이 맞춘다
  async function renameOwn(key, name) {
    const {error} = await client.schema('purchase').from('custom_category').update({name}).eq('category', key).select('category').single();
    if (error) throw error;
    if (tree.hasName(key)) { const over = await override(key, name); if (over.error) throw over.error; }
    changed();
    await read();
  }
  // warm(): 첫 글자를 치기 전에 목록을 만들어 둔다. ready(): 만들어져 있어 기다릴 것이 없다
  return {...tree, names, read, find, renameOwn, changed, warm:() => void build(), ready:() => Boolean(index)};
}

// 구매 화면이 아닌 곳에서 쓰는 카테고리 세기: 기록 DB에서 한 번만 읽는다
export function usedCategories(client, signal) {
  let found;
  return () => found ??= createApi(client, signal)('read').then(state => ({counts:countByCategory(connect(state)), categories:state.categories}), error => { found = null; throw error; });
}
