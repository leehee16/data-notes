// 구매 목록의 줄: 산 날 아래에 상품마다 한 줄.
import {el} from '../../design/ui.js';
import {badgeDrawing, writerName} from '../../design/badges.js';
import {categoryLine} from '../../shared/purchase/category-line.js';
import {byDay, extraText, isGoods, kindText, orderedText, ownedCount, pickedBy, sellerText} from '../../shared/purchase/purchases-model.js';
import {known, whenText} from './purchases-text.js';
import {press, toggle} from './view-parts.js';

// kept(): 줄의 자리. badge(): 로그인한 계정의 배지 그림. open(창): 창을 연다. parts: line-parts.js
export function purchaseList({categories, kept, badge, open, parts, setRecognized, setBadge}) {
  const {kinds, parcelOf, countOf, ownSwitch} = parts;
  function categoryLink(product, mark, line, otherwise) {
    const node = press(product.category ? null : otherwise, 'buy-link', mark, () => open({view:'product', tab:'category', line:line.id}));
    const name = pickedBy(product);
    if (product.category) node.append(categoryLine(categories.trail(product.category).slice(-1))); // 목록에는 맨 아래 이름만. 전체 갈래는 창에
    if (name) node.append(el('span', name, 'buy-by'));
    return node;
  }
  // 택배 상자 옆(상자가 없으면 이름 아래 맨 앞)에 있고, 누르면 창을 열지 않고 내 배지를 붙인다. 검토 대기의 줄에만 있다
  function mine(line, name) {
    const node = press(null, 'buy-mine', 'mine ' + line.id, () => setBadge(line, true));
    node.append(writerName(badgeDrawing(badge()) ? '' : '배지', badge()));
    node.setAttribute('aria-label', name + ' 내 배지 붙이기');
    return node;
  }
  const mineOf = line => line.product.kind && line.confirmed === false ? [mine(line, line.product.name)] : []; // 구분을 고르기 전에는 붙일 수 없다
  function row(line) {
    const node = el('div', null, 'buy-row'), ordered = orderedText(line), {product} = line;
    const main = el('div', null, 'buy-main'), shownName = line.recognized && product ? product.name : ordered;
    node.append(main, toggle(line.recognized, shownName + ' 인식', 'rec ' + line.id, on => setRecognized(line, on)));
    if (!line.recognized) node.dataset.off = '';
    if (!line.recognized || !product) { main.append(press(ordered, 'buy-link buy-name', 'order-of ' + line.id, () => open({view:'order', line:line.id}))); return node; }
    const links = el('div', null, 'buy-links'), todo = kept().asked.has(line.id);
    const name = press(null, 'buy-link buy-name', 'product ' + line.id, () => open({view:'product', line:line.id}));
    name.append(line.confirmed ? writerName(product.name, badge()) : product.name);
    if (line.confirmed) name.setAttribute('aria-label', product.name + ' 내 배지');
    main.append(name);
    const small = known([sellerText(line), extraText(line)]);
    if (small) main.append(el('span', small, 'buy-ordered'));
    links.append(categoryLink(product, 'category ' + line.id, line, '카테고리'));
    if (!todo) links.append(press(kindText(product.kind), 'buy-link', 'kind ' + line.id, () => open({view:'product', line:line.id})));
    links.append(...countOf(line));
    links.prepend(...parcelOf(line, product.name), ...mineOf(line));
    if (links.childElementCount) node.append(links);
    if (product.kind && isGoods(product) && line.things.length === 1) node.append(ownSwitch(line.things[0], product.name + ' 소유'));
    else if (product.kind && isGoods(product) && line.things.length) {
      const some = press(`${ownedCount(line)}/${line.things.length}`, 'buy-link buy-some', 'some ' + line.id, () => open({view:'things', line:line.id}));
      some.setAttribute('aria-label', `${product.name} 소유 ${line.things.length}개 중 ${ownedCount(line)}개`);
      node.append(some);
    }
    if (todo) node.append(kinds(product, 'pick ' + line.id, product.name));
    return node;
  }
  // 목록에는 산 날 아래에 상품만 있다. 산 곳, 금액, 결제는 상품을 누르면 뜨는 창의 주문 탭에
  const list = groups => byDay(groups).flatMap(({orders}) => [el('h3', whenText(orders[0][0]) || '날짜 미상', 'buy-day'), ...orders.flat().map(row)]);
  return list;
}
