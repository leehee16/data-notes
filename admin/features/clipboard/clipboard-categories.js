// 분류 관리 창(design/name-list.js)에 클립보드의 표를 잇는다.
import { nameList } from '../../design/name-list.js';

export function createCategoryDialog(client, {getCategories, onChange, notice}) {
  const table = () => client.schema('clipboard').from('categories');
  return nameList({title:'분류', notice, lists:[{
    word:'분류', maxLength:20, reload:onChange,
    items:() => getCategories().map(({id, name}) => ({id, name})),
    add:name => table().insert({name}),
    rename:(id, name) => table().update({name}).eq('id', id).select('id'),
    order:ids => client.schema('clipboard').rpc('order_categories', {p_ids:ids}),
    remove:id => table().delete().eq('id', id).select('id'),
    askRemove:({name}) => `'${name}' 분류를 지울까요? 항목은 '분류 전'이 돼요.`,
  }]});
}
