// 항목 관리 창(design/name-list.js): 카테고리마다 먼저 뜨는 속성의 항목. 표 purchase.category_attributes(한 줄 = 카테고리 하나의 키 하나).
// 탭은 프로덕트의 카테고리, 키가 있는 위 갈래, 모든 카테고리. 이름을 고치면 그 키를 쓰는 곳 모두에서 바뀌고, 지우면 여기에서만 빠지고 적은 값은 남는다.
import {nameList} from '../../design/name-list.js';
import {EVERY, keysAt} from './things-model.js';

// line: 프로덕트의 카테고리 자신부터 맨 위 갈래까지. nameOf(값): 카테고리의 이름. details(): 지금 읽어 둔 속성. reload(): 저장한 뒤 다시 읽기. 바로 열고, 닫으면 치운다
export function categoryKeys(client, {notice, line, nameOf, details, reload, onClosed}) {
  const purchase = () => client.schema('purchase');
  const list = at => {
    const stored = at === EVERY ? '' : at, label = at === EVERY ? '모든 카테고리' : nameOf(at);
    return {
      value:at, label, word:'항목', maxLength:40,
      items:() => keysAt(details(), at).map(one => ({id:String(one.attribute_id), name:one.name})),
      reload,
      add:name => purchase().rpc('add_category_attribute', {p_category:stored, p_name:name}),
      rename:(id, name) => purchase().from('attributes').update({name}).eq('attribute_id', id).select('attribute_id'),
      order:ids => purchase().rpc('order_category_attributes', {p_category:stored, p_ids:ids}),
      remove:id => purchase().from('category_attributes').delete().eq('category', stored).eq('attribute_id', id).select('attribute_id'),
      askRemove:({name}) => `'${name}' 항목을 ${label}에서 지울까요? 적은 내용은 남아요.`,
    };
  };
  const shown = [...line, EVERY].filter((at, i) => !i || at === EVERY || keysAt(details(), at).length);
  const box = nameList({title:'항목 관리', notice, lists:shown.map(list)});
  box.open(shown[0], () => { box.element.remove(); onClosed(); });
  return box;
}
