// 프로덕트 카테고리의 이름. 표준 분류의 이름과 갈래는 기록 DB의 창구가 주고, 직접 고친 이름은 표 purchase.product_categories(한 줄 = 카테고리 하나)에 적는다.
// 프로덕트에 적힌 값(key)은 규칙도 쓰므로 여기서 만들거나 지우지 않는다.
import {categoryTree} from './category-tree.js';
import {createApi} from './purchases-api.js';
import {connect, countByCategory} from './purchases-model.js';

// 카테고리의 이름과 갈래(category-tree.js)와, 관리 창(design/name-list.js)에 넣을 탭 names.
// used(): 쓰는 카테고리마다 프로덕트 수 {counts:Map, categories:창구가 준 이름}(약속도 된다). onChange(): 창에서 바꾼 뒤
export function productCategories(client, {used, onChange} = {}) {
  const tree = categoryTree();
  let counts = null;
  const table = () => client.schema('purchase').from('product_categories');
  async function read() {
    const {data, error} = await table().select('key,name').order('position').order('name');
    if (error) throw error;
    tree.setNames(data);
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
  // 이름으로 카테고리 찾기. 찾은 key를 보일 순서대로 준다. leaf: 마지막 층만
  async function find(call, name, leaf = false) {
    const {found, categories} = await call('categories', {name, ...leaf ? {leaf} : {}});
    tree.take(categories);
    return found;
  }
  return {...tree, names, read, find};
}

// 구매 화면이 아닌 곳에서 쓰는 카테고리 세기: 기록 DB에서 한 번만 읽는다
export function usedCategories(client, signal) {
  let found;
  return () => found ??= createApi(client, signal)('read').then(state => ({counts:countByCategory(connect(state)), categories:state.categories}), error => { found = null; throw error; });
}
