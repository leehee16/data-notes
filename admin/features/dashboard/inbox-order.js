// 수신함에서 연 주문의 팝업: 산 물건과 값을 보이고, 그 자리에서 인식·소유·받음을 정한다.
// 읽고 적는 창구와 계산은 구매 화면의 것(purchases-api.js, purchases-model.js)이고, 스위치와 상자의 모양도 purchases.css를 쓴다.
// 이름과 값은 먼저 보이고, 스위치는 창구의 답이 오면 붙는다.
import {button, el} from '../../design/ui.js';
import {popup} from '../../design/popup.js';
import {createApi, reason} from '../../shared/purchase/purchases-api.js';
import {connect, setReceived} from '../../shared/purchase/purchases-model.js';
import {receiveIcon} from '../../shared/purchase/receive-icon.js';
import {arrivedText, askOwned, itemNote, orderLines, parcels} from './inbox-logic.js';

export function createOrderSheet({client, signal, notice, onClose}) {
  const call = createApi(client, signal);
  const sheet = popup({onClose() { shown = null; onClose(); }});
  let shown = null, data = null, saving = Promise.resolve(), waiting = 0;

  function take(state) {
    if (signal.aborted) return;
    data = connect(state);
    paint();
  }
  async function read() {
    sheet.foot.replaceChildren();
    try {
      await saving;
      const state = await call('read');
      if (!waiting) take(state); // 읽는 사이에 누른 것이 있으면 그 답이 더 새것이다
    } catch (error) {
      if (signal.aborted) return;
      notice.bad(reason(error, '인식과 소유를 불러오지 못했어요. 다시 읽기를 눌러 주세요.'));
      sheet.foot.replaceChildren(button('다시 읽기', {onClick() { notice.clear(); void read(); }}));
    }
  }
  // 차례대로 하나씩 보내고, 화면에는 먼저 보인다. 뒤에 더 누른 것이 있으면 마지막 답만 옮긴다
  function save(answers) {
    waiting++;
    saving = saving.then(() => call('save', {answers})).then(({state}) => {
      waiting--;
      if (!waiting) take(state);
    }, async error => {
      waiting--;
      if (signal.aborted) return;
      try { take(await call('read')); } catch { /* 아래 안내가 다시 누르라고 알린다 */ }
      notice.bad(reason(error, '저장하지 못했어요. 다시 눌러 주세요.'));
    });
    paint();
  }
  const key = line => ({order_id:line.order_id, line_no:line.line_no});
  function setRecognized(line, on) {
    line.recognized = on;
    save([{...key(line), recognized:on ? null : false}]);
  }
  // 한 줄에 물건이 여럿이면 함께 켜고 끈다. 하나씩은 구매 화면에서 정한다
  function setOwned(line, owned) {
    for (const thing of line.things) Object.assign(thing, {owned, owned_by:'input'});
    save(line.things.map(thing => ({thing:thing.id, owned})));
  }
  function receive(lines, on) {
    for (const line of lines) setReceived(line, on);
    save(lines.map(line => ({...key(line), received:on || null})));
  }

  // mark: 다시 그린 뒤 초점을 되찾을 이름
  function press(className, mark, name, state, on, onChange) {
    const node = el('button', null, className);
    node.type = 'button';
    node.dataset.mark = mark;
    node.setAttribute('aria-label', name);
    node.setAttribute(state, String(on));
    node.addEventListener('click', () => onChange(!on));
    return node;
  }
  const toggle = (mark, name, on, onChange) => {
    const node = press('buy-switch', mark, name, 'aria-checked', on, onChange);
    node.setAttribute('role', 'switch');
    return node;
  };
  function paint() {
    if (!shown) return;
    const lines = orderLines(data, shown), boxes = parcels(lines), mark = document.activeElement?.dataset?.mark;
    const when = el('div', null, 'inbox-when');
    when.append(el('span', arrivedText(shown.at)));
    if (boxes.length) {
      const all = boxes.every(line => line.received), node = press('buy-parcel', 'parcel', '받음', 'aria-pressed', all, on => receive(boxes, on));
      node.append(receiveIcon(all));
      when.prepend(node);
    }
    const head = el('div', null, 'inbox-item inbox-item-head');
    if (!data || lines.some(Boolean)) head.append(el('span', '인식'), el('span', '소유'));
    sheet.body.replaceChildren(when, head, ...shown.items.map((item, i) => {
      const node = el('div', null, 'inbox-item'), text = el('div'), note = itemNote(item, shown.currency), line = lines[i];
      text.append(el('b', item.name), ...note ? [el('small', note)] : []);
      node.append(text);
      if (!line) return node;
      if (!line.recognized) node.dataset.off = '';
      node.append(toggle('recognized ' + i, item.name + ' 인식', line.recognized, on => setRecognized(line, on)));
      if (askOwned(line)) node.append(toggle('owned ' + i, item.name + ' 소유', line.things.every(thing => thing.owned), on => setOwned(line, on)));
      return node;
    }));
    if (mark) [...sheet.body.querySelectorAll('[data-mark]')].find(node => node.dataset.mark === mark)?.focus({preventScroll:true});
  }

  return {
    open(title, order) {
      shown = order;
      sheet.heading.textContent = title;
      paint();
      sheet.open();
      void read();
    },
    get isOpen() { return sheet.isOpen; },
    dispose() { sheet.element.remove(); },
  };
}
