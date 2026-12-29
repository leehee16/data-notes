// 프로덕트 팝업의 배지 탭
import {el} from '../../design/ui.js';
import {writerName} from '../../design/badges.js';
import {categoryLine} from '../../shared/purchase/category-line.js';
import {isGoods, kindText, ownedCount} from '../../shared/purchase/purchases-model.js';
import {whenWhere} from './purchases-text.js';
import {fact, facts, press} from './view-parts.js';

// 산 것 한 줄의 지금 값을 보고 배지를 붙인다. 구분을 모르면 여기서 고른다
// badge: 로그인한 계정의 배지 그림. kinds(프로덕트, 이름표, 이름): 구분 버튼. setBadge(줄, 붙일지)
export function badgePanel(line, {badge, categories, kinds, setBadge}) {
  const {product, things} = line, goods = isGoods(product), owned = ownedCount(line);
  const own = !product.kind || !goods || !things.length || things.every(thing => thing.owned === null) ? '' : things.length > 1 ? `${owned}/${things.length}` : owned ? '소유' : '무소유';
  const values = [['산 때', whenWhere(line)], ['이름', product.name], ['카테고리', product.category && categoryLine(categories.trail(product.category))], ['구분', product.kind && kindText(product.kind)], ['소유', own]];
  const attach = press(null, 'button buy-attach', 'badge', () => setBadge(line, !line.confirmed));
  attach.append(writerName(line.confirmed ? '배지 떼기' : '내 배지 붙이기', badge));
  attach.disabled = !product.kind || line.confirmed === undefined; // 창구가 아직 배지를 모르면 confirmed가 오지 않는다
  return [facts(null, values.filter(([, value]) => value).map(([name, value]) => fact(name, typeof value === 'string' ? el('b', value) : value))), ...product.kind ? [] : [kinds(product, 'badge-kind', product.name)], attach];
}
