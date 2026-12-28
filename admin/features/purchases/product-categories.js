// 프로덕트 카테고리의 이름과 순서. 표 purchase.product_categories(한 줄 = 카테고리 하나). 프로덕트에 적힌 값(key)은 규칙도 쓰므로 여기서 만들거나 지우지 않는다.
import {createApi} from './purchases-api.js';
import {connect, countByCategory} from './purchases-model.js';

// 목록과, 관리 창(design/name-list.js)에 넣을 탭 names. count(): 카테고리마다 프로덕트 수 Map(약속도 된다). onChange(): 창에서 바꾼 뒤
export function productCategories(client, {count = () => null, onChange} = {}) {
  let list = [], counts = null;
  const purchase = () => client.schema('purchase');
  async function read() {
    const {data, error} = await purchase().from('product_categories').select('key,name').order('position').order('name');
    if (error) throw error;
    list = data;
  }
  const names = {
    value:'product', label:'프로덕트 카테고리', word:'카테고리', unit:'개', maxLength:40,
    items:() => list.map(({key, name}) => ({id:key, name, count:counts ? counts.get(key) ?? 0 : undefined})),
    async read(draw) {
      await read();
      Promise.resolve(count()).then(found => { counts = found; draw(); }, () => {}); // 못 세면 수 없이 보인다
    },
    async reload() { await read(); onChange?.(); },
    rename:(key, name) => purchase().from('product_categories').update({name}).eq('key', key).select('key'),
    order:keys => purchase().rpc('order_categories', {p_keys:keys}),
  };
  return {names, read, get list() { return list; }, text:key => list.find(one => one.key === key)?.name ?? ''};
}

// 구매 화면이 아닌 곳에서 세기: 기록 DB에서 한 번만 읽는다
export function countedProducts(client, signal) {
  let found;
  return () => found ??= createApi(client, signal)('read').then(state => countByCategory(connect(state)), error => { found = null; throw error; });
}
