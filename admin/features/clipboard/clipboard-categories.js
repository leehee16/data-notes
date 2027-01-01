// 분류 관리 창(design/name-list.js)에 클립보드의 표를 잇는다.
import { nameList } from '../../design/name-list.js';
import { clipboardCategoryNames } from '../../shared/taxonomy/clipboard.js';

export function createCategoryDialog(client, {getCategories, onChange, notice}) {
  return nameList({title:'분류', notice, lists:[{
    ...clipboardCategoryNames(client), reload:onChange,
    items:() => getCategories().map(({id, name}) => ({id, name})),
  }]});
}
