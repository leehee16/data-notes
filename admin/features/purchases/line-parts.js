// 산 상품 한 줄에서 답하는 조각: 구분, 받음, 물건 수, 소유, 별칭. 목록과 팝업의 여러 탭이 같이 쓴다.
import {el} from '../../design/ui.js';
import {countRows} from '../../shared/purchase/count-rows.js';
import {DURABLE, KINDS, extraText, hasParcel, pieces} from '../../shared/purchase/purchases-model.js';
import {known, whenWhere} from './purchases-text.js';
import {receiveIcon} from '../../shared/purchase/receive-icon.js';
import {leaveToSave, press, toggle} from './view-parts.js';

// open(창): 창을 연다. 나머지는 답을 적는 것(purchase-actions.js)
export function lineParts({open, chooseKind, receive, setOwned, setOrder, setAlias, setCount}) {
  function kinds(product, mark, name) {
    const node = el('div', null, 'buy-kinds');
    node.setAttribute('role', 'group');
    node.setAttribute('aria-label', name + ' 구분');
    node.append(...KINDS.map(([kind, text]) => {
      const one = press(text, 'button buy-kind', `${mark} ${kind}`, () => chooseKind(product, kind));
      one.setAttribute('aria-pressed', String(product.kind === kind));
      return one;
    }));
    return node;
  }
  // 이름 아래 맨 앞에 있고, 누르면 그 자리에서 모양만 바뀐다
  function parcel(line, name) {
    const received = Boolean(line.received), node = press(null, 'buy-parcel', 'parcel ' + line.id, () => receive(line, !received));
    node.append(receiveIcon(received));
    node.setAttribute('aria-label', name + ' 받음');
    node.setAttribute('aria-pressed', String(received));
    return node;
  }
  // 주문에서 답할 것 가운데 글자 줄에 놓는 것: 받음, 물건 수
  const parcelOf = (line, name) => hasParcel(line) ? [parcel(line, name)] : [];
  const countOf = line => line.product.kind === DURABLE ? [press(`물건 ${pieces(line).toLocaleString('ko-KR')}개`, 'buy-link', 'count ' + line.id, () => open({view:'things', line:line.id}))] : [];
  function ownSwitch(thing, name) {
    const node = toggle(Boolean(thing.owned), name, 'own ' + thing.id, on => setOwned(thing, on));
    node.classList.add('buy-own');
    return node;
  }
  // 주문 탭에 있다. 둘 이상이면 주문 통째로 인식을 켜고 끈다
  const orderSwitch = lines => lines.length > 1 ? [toggle(lines.some(x => x.recognized), whenWhere(lines[0]) + ' 주문 인식', 'order ' + lines[0].order_id, value => setOrder(lines, value))] : [];
  // 물건 탭의 산 상품 한 줄: 산 때와 옵션, 물건 수, 그 줄의 물건들
  function countedLine(line, product) {
    const when = known([extraText(line), whenWhere(line)]), many = line.things.length > 1;
    return [el('h4', when, 'buy-count-head'), ...countRows(line, count => setCount(line, count)),
      ...line.things.map((thing, i) => thingEntry(thing, product, many ? i + 1 + '번' : '', known([when, many && i + 1 + '번'])))];
  }
  // 물건 하나: 별칭 칸(비어 있으면 프로덕트명이 흐리게 보인다), 소유. label: 읽어 주는 이름에 붙는 말
  function thingEntry(thing, product, small, label = small) {
    const node = el('div', null, 'buy-entry'), words = el('div'), input = el('input', null, 'control buy-alias');
    input.value = thing.alias ?? '';
    input.placeholder = product.name;
    input.maxLength = 100;
    input.dataset.mark = 'alias ' + thing.id;
    input.setAttribute('aria-label', `${label} 별칭`);
    leaveToSave(input, () => setAlias(thing, input.value));
    words.append(input, ...small ? [el('small', small)] : []);
    node.append(words, ownSwitch(thing, `${product.name} ${label} 소유`));
    return node;
  }
  return {kinds, parcelOf, countOf, ownSwitch, orderSwitch, countedLine, thingEntry};
}
