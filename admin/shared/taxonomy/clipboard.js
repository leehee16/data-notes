// 클립보드 분류. 표 clipboard.categories(한 줄 = 분류 하나). 관리 창(design/name-list.js)에 넣을 것: 클립보드 화면의 창과 분류 편집기가 같이 쓴다.
export function clipboardCategoryNames(client) {
  const table = () => client.schema('clipboard').from('categories');
  return {
    word:'분류', maxLength:20,
    add:name => table().insert({name}),
    rename:(id, name) => table().update({name}).eq('id', id).select('id'),
    order:ids => client.schema('clipboard').rpc('order_categories', {p_ids:ids}),
    remove:id => table().delete().eq('id', id).select('id'),
    askRemove:({name}) => `'${name}' 분류를 지울까요? 항목은 '분류 전'이 돼요.`,
  };
}
