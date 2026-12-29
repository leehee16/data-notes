// 주문 하나를 보이는 자리(팝업의 주문 탭과 주문 창)
import {el} from '../../design/ui.js';
import {canSplit, methodText, moneyText, orderLines, orderMoney, orderedText, originText, stateText} from '../../shared/purchase/purchases-model.js';
import {clock, dayText, known, whenWhere} from './purchases-text.js';
import {entry, fact, facts, heads, leaveToSave, press, toggle} from './view-parts.js';

// data(): 지금 읽어 둔 것. open(창): 창을 연다. sheet: 창. parts: line-parts.js
export function orderView({data, open, sheet, parts, setRecognized, setMemo, split}) {
  const {parcelOf, countOf, orderSwitch} = parts;
  // 주문 하나를 기록 그대로: 산 날, 산 곳, 상태, 주문번호, 기록이 온 곳 → 상품마다 답할 것 → 금액 → 결제 → 배송. here: 지금 보고 있는 프로덕트
  function wholeOrder(lines, here = null) {
    const node = el('section', null, 'buy-whole'), head = el('div', null, 'buy-whole-head'), words = el('div'), [line] = lines, {order} = line, sold = orderLines(data(), lines);
    words.append(el('h3', whenWhere(line)));
    if (order) words.append(el('small', known([stateText(order), clock.format(new Date(order.at)) + ' 주문'])), el('small', '주문번호 ' + order.order_no), el('small', '출처 ' + (originText(order) || '정보 없음')));
    head.append(words, ...orderSwitch(lines));
    node.append(head, heads('상품', '인식'), ...sold.map(one => soldEntry(one, order, here)));
    if (!order) return node;
    node.append(
      facts('금액', orderMoney(order).map(([name, value]) => fact(name, el('b', value)))),
      facts('결제', order.payments.length ? order.payments.map(payment => entry(methodText(payment), paidText(payment), el('b', moneyText(payment.amount, payment.currency)))) : [el('p', '결제 정보 없음', 'buy-ordered')]),
      ...order.shipments.length ? [facts('배송', order.shipments.map(box => entry(known([box.carrier ?? '택배']) + (box.invoice_no ? ' ' + box.invoice_no : ''), sentText(box, sold, order.shipments.length > 1), el('b', stateText(box)))))] : []);
    return node;
  }
  const momentText = at => at ? `${dayText(new Date(at))} ${clock.format(new Date(at))}` : '';
  const paidText = payment => known([momentText(payment.at), ...new Set([payment.store, payment.payee]), payment.ref_no && '승인번호 ' + payment.ref_no, payment.orders > 1 && `주문 ${payment.orders}건 함께 결제`,
    payment.status !== '승인' && [payment.status, moneyText(payment.canceled_amount, payment.currency), momentText(payment.canceled_at)].filter(Boolean).join(' ')]);
  // 상자가 여럿이면 무엇이 들었는지도
  const sentText = (box, sold, many) => known([box.shipped_at && '발송 ' + momentText(box.shipped_at), box.delivered_at && '도착 ' + momentText(box.delivered_at), many && sold.filter(one => one.shipment === box.id).map(orderedText).join(' / ')]);
  // 상품 한 줄. 다른 프로덕트의 이름을 누르면 그 프로덕트로 간다. 취소·반품한 줄에는 스위치가 없다
  function soldEntry(one, order, here) {
    const {line} = one, name = orderedText(one), node = el('div', null, 'buy-entry'), words = el('div');
    const small = known([one.seller, one.quantity > 1 && one.quantity.toLocaleString('ko-KR') + '개', moneyText(one.amount, order?.currency), one.status && stateText(one) !== stateText(order) && stateText(one)]);
    const linked = line?.recognized && line.product && line.product !== here;
    words.append(linked ? press(name, 'buy-link buy-sold', 'go ' + line.id, () => { open({view:'product', line:line.id}); sheet.body.scrollTop = 0; }) : el('span', name), ...small ? [el('small', small)] : []);
    node.append(words);
    if (!line) { node.dataset.off = ''; return node; }
    const memo = line.memo === undefined ? [] : [memoField(line, name)]; // 창구가 아직 메모를 모르면 오지 않는다
    node.append(toggle(line.recognized, `${name} ${whenWhere(line)} 인식`, 'rec ' + line.id, on => setRecognized(line, on)));
    if (!line.recognized || !line.product) { node.dataset.off = ''; words.append(...memo); return node; }
    const links = el('div', null, 'buy-links');
    links.append(...parcelOf(line, name), ...countOf(line), ...canSplit(line) ? [press('나누기', 'buy-link', 'split ' + line.id, () => void split(line))] : []);
    if (links.childElementCount) words.append(links);
    words.append(...memo);
    return node;
  }
  // 산 상품에 적는 메모. 인식과 상관없이 적는다
  function memoField(line, name) {
    const input = el('input', null, 'control buy-memo');
    input.value = line.memo ?? '';
    input.placeholder = '메모';
    input.maxLength = 300;
    input.dataset.mark = 'memo ' + line.id;
    input.setAttribute('aria-label', name + ' 메모');
    return leaveToSave(input, () => setMemo(line, input.value));
  }
  return wholeOrder;
}
