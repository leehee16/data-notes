// 산 상품 한 줄의 물건 수: 산 개수, 한 개에 든 물건(− +), 규칙인지 직접 입력인지, 묶음. 프로덕트 팝업과 물건 팝업이 같이 쓴다.
import {button, el} from '../../design/ui.js';

const num = count => count.toLocaleString('ko-KR');

export function countRows(line, onChange) {
  const count = line.item_count ?? 1, quantity = line.quantity ?? 1;
  const bundle = line.things.find(thing => thing.bought); // 많으면 물건 하나로 묶고 산 수를 적는다(기준은 DB의 규칙)
  const row = (name, value) => { const node = el('div', null, 'buy-fact'); node.append(name, value); return node; };
  const step = el('div', null, 'buy-step');
  const less = button('−', {onClick:() => { if (count > 1) onChange(count - 1); }}), more = button('+', {onClick:() => onChange(count + 1)});
  less.setAttribute('aria-label', '하나 줄이기');
  less.dataset.mark = 'less ' + line.id;
  more.setAttribute('aria-label', '하나 늘리기');
  more.dataset.mark = 'more ' + line.id;
  step.append(less, el('b', num(count)), more);
  const name = el('span', quantity > 1 ? '한 개에 든 물건' : '물건');
  name.append(el('span', line.item_count_by === 'input' ? '직접 입력' : '규칙', 'buy-by'));
  return [
    ...quantity > 1 ? [row(el('span', '산 개수'), el('b', num(quantity) + '개'))] : [],
    row(name, step),
    ...bundle ? [row(el('span', '묶음'), el('b', `1개 · ${num(bundle.bought)}개`))] : [],
  ];
}
