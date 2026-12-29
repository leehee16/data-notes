// 카테고리를 맨 위 갈래부터 자신까지 한 줄로 보인다: 전자기기 › 입력 장치 › 키보드(마지막만 굵게). names: category-tree.js의 trail(값)
import {el} from '../../design/ui.js';
import {STEP} from './category-tree.js';

export function categoryLine(names) {
  const node = el('span', null, 'category-line');
  if (names.length > 1) node.append(names.slice(0, -1).join(STEP) + STEP);
  if (names.length) node.append(el('b', names.at(-1)));
  return node;
}
