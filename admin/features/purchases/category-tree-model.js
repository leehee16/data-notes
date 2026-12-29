// 카테고리 나무의 계산. 마디 하나 = 카테고리 하나. 프로덕트가 든 것과 직접 만든 것(비어 있어도), 그리고 그 위 갈래로 짠다.
import {ordersOf} from './purchases-model.js';

// categories: category-tree.js의 above·order·text. custom: purchase.custom_category의 줄 [{category, name, parent}]
export function buildTree({products, custom = [], categories}) {
  const nodes = new Map(), roots = [];
  // chain: 맨 위 갈래부터
  function place(chain) {
    let parent = null;
    for (const key of chain) {
      if (!nodes.has(key)) {
        nodes.set(key, {key, parent, children:[], own:[], count:0});
        (parent ? nodes.get(parent).children : roots).push(key);
      }
      parent = key;
    }
    return nodes.get(parent);
  }
  const chainOf = key => categories.above(key).reverse();
  for (const row of custom) place([...chainOf(row.parent), row.category]);
  for (const product of products) {
    if (!product.category || !ordersOf(product).length) continue;
    place(chainOf(product.category)).own.push(product);
  }
  for (const node of nodes.values()) for (let at = node; at; at = nodes.get(at.parent)) at.count += node.own.length;
  // 형제끼리는 가나다순. 직접 만든 것도 섞여서 이름 차례로 선다
  const sorted = keys => keys.sort((a, b) => categories.text(a).localeCompare(categories.text(b), 'ko'));
  for (const node of nodes.values()) { sorted(node.children); node.own.sort((a, b) => a.name.localeCompare(b.name, 'ko')); }
  return {nodes, roots:sorted(roots)};
}
// 보이는 줄: 펼친 마디의 아래만. [{node, depth}]
export function treeRows({nodes, roots}, opened) {
  const rows = [];
  const walk = (keys, depth) => {
    for (const key of keys) {
      const node = nodes.get(key);
      rows.push({node, depth});
      if (opened.has(key)) walk(node.children, depth + 1);
    }
  };
  walk(roots, 0);
  return rows;
}
// 같은 이름으로 보는 기준은 창구와 같다: 빈칸과 대소문자를 빼고 같으면 같은 이름
export const sameName = (one, other) => one.replace(/\s/g, '').toLowerCase() === other.replace(/\s/g, '').toLowerCase();
