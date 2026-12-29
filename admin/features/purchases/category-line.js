// 카테고리를 맨 위 갈래부터 자신까지 한 줄로 보인다: 전자기기 › 입력 장치 › 키보드(마지막만 굵게). names: category-tree.js의 trail(값)
import {el} from '../../design/ui.js';
import {STEP} from './category-tree.js';

export function categoryLine(names) {
  const node = el('span', null, 'category-line');
  if (names.length > 1) node.append(names.slice(0, -1).join(STEP) + STEP);
  if (names.length) node.append(el('b', names.at(-1)));
  return node;
}

// 갈래를 층마다 누를 수 있게 만든다. keys: 맨 위 갈래부터. step(key): 누르는 단추, 누를 것이 없는 층은 null
export function categoryCrumbs(keys, text, step) {
  const node = el('span', null, 'buy-crumbs');
  keys.forEach((key, at) => {
    const one = step(key) ?? el('span');
    one.append(at === keys.length - 1 ? el('b', text(key)) : text(key));
    node.append(...at ? [STEP] : [], one);
  });
  return node;
}
// 이름 오른쪽 위의 층 번호(맨 위가 1). 마지막 층은 번호를 칠한다
export function categoryLevel(depth, last) {
  const node = el('sup', String(depth), 'buy-level');
  node.dataset.last = String(last);
  node.setAttribute('aria-label', `${depth}층${last ? ', 마지막 층' : ''}`);
  return node;
}
