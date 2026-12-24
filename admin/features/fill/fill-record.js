// 한 줄 자세히 보기. 이어진 줄로 옮겨 다녀도 같은 창 안이고, 뒤로 가면 보던 줄이 나온다. 목록은 뒤에 그대로 있다.
import {button, el, empty, field, searchBox} from '../../design/ui.js';
import {ask, popup} from '../../design/popup.js';
import {reason} from './fill-api.js';
import {blank, dayText} from './fill-logic.js';
import {answers, factList, tags} from './fill-parts.js';

export function createRecord({call, notice, onClose}) {
  let trail = [], turn = 0, changed = false, edits = [];
  const box = popup({wide:true, className:'fill-popup', changed:() => edits.some(edit => edit()), onClose() { turn++; trail = []; edits = []; if (changed) { changed = false; onClose(true); } }});
  const back = button('뒤로', {className:'ui-popup-start', onClick:() => { trail.pop(); void show(); }});
  const section = (title, ...nodes) => { const node = el('section', null, 'fill-part'); node.append(el('h3', title), ...nodes.filter(Boolean)); return node; };

  // 답 적기. 목록에서도 쓴다. 저장됐으면 true
  async function answer(body) {
    notice.busy('저장 중…');
    try {
      const result = await call('answer', body);
      if (result.lost) {
        notice.clear('busy');
        const question = `물건의 소유 표시와 직접 이은 것 ${result.lost}개가 같이 지워져요. 지울까요?`;
        if (!await (box.isOpen ? box.ask(question, '지우기') : ask(question, '지우기'))) return false;
        return answer({...body, sure:true});
      }
      notice.ok('저장했어요');
      return true;
    } catch (error) {
      notice.bad(reason(error, '저장하지 못했어요. 다시 눌러 주세요.'));
      return false;
    }
  }
  const write = async body => { const saved = await answer(body); if (saved) { changed = true; void show(); } return saved; };

  async function open(target) { trail.push(target); await show(); }
  async function show() {
    const mine = ++turn, target = trail.at(-1);
    notice.busy('불러오는 중…');
    try {
      const data = await call('record', target);
      if (mine !== turn) return;
      notice.clear('busy');
      paint(data);
      box.open();
    } catch (error) {
      if (mine !== turn) return;
      trail.pop();
      notice.bad(reason(error, '이 줄을 불러오지 못했어요. 다시 눌러 주세요.'));
    }
  }

  function paint(data) {
    const {row} = data;
    edits = [];
    box.heading.replaceChildren(el('span', data.label, 'ui-tag'), ' ', row.title ?? row.key.join(' '));
    box.foot.replaceChildren(...trail.length > 1 ? [back] : []);
    box.body.replaceChildren(...[
      row.asks.length && answers(row.asks, (one, value) => write({kind:one.kind, key:row.key[0], answer:value})),
      dayText(row.at) && el('p', dayText(row.at), 'fill-day'),
      factList(data.columns.filter(column => !column.hand), row.cells),
      hands(data.table, data.columns, row),
      data.level && !data.fillable && el('p', '이 단계에는 고친 값을 적을 자리가 아직 없어요.', 'fill-day'),
      row.checks.length && section('걸린 점검', ...row.checks.map(item => el('p', item.detail ? `${item.check}: ${item.detail}` : item.check, 'fill-detail'))),
      ...data.pairs.map(pairs => pairPart(data, pairs)),
      ...data.related.filter(part => part.rows.length).map(part => nearPart(data, part)),
    ].filter(Boolean));
  }

  // 직접 세거나 적는 칸
  function hands(table, columns, row) {
    const mine = columns.filter(column => column.hand);
    if (!mine.length) return null;
    const node = el('div', null, 'ui-form-row fill-hand');
    for (const column of mine) {
      const input = el('input', null, 'control');
      const number = /^(small|big)?int|^integer|^numeric|^real|^double/.test(column.type);
      input.type = column.type === 'date' ? 'date' : 'text';
      if (number) input.inputMode = 'decimal';
      const before = blank(row.cells[column.name]) ? '' : String(row.cells[column.name]);
      input.value = before;
      edits.push(() => input.isConnected && input.value.trim() !== before);
      const save = button('저장', {small:true, onClick:async () => {
        save.disabled = true;
        notice.busy('저장 중…');
        try {
          await call('field', {table, key:row.key, column:column.name, value:input.value.trim() || null});
          notice.ok('저장했어요');
          changed = true;
          void show();
        } catch (error) { save.disabled = false; notice.bad(reason(error, '저장하지 못했어요. 다시 눌러 주세요.')); }
      }});
      input.addEventListener('keydown', event => { if (event.key === 'Enter' && !event.isComposing) { event.preventDefault(); save.click(); } });
      node.append(field(column.label, input), save);
    }
    return node;
  }

  // 이어진 줄
  function nearPart(data, part) {
    const list = el('ul', null, 'fill-list');
    for (const row of part.rows) {
      const item = el('li', null, 'fill-row');
      const node = el(part.open ? 'button' : 'div', null, 'fill-open');
      if (row.title) {
        const title = el('span', null, 'fill-title');
        title.append(el('span', row.title), el('span', dayText(row.at), 'fill-day'));
        node.append(title);
      }
      const by = part.linkBy && row.link?.[part.linkBy];
      node.append(...[factList(part.columns.filter(column => !column.hand).map(({ask:_, ...column}) => column), row.cells), row.link && factList(part.link, row.link)].filter(Boolean));
      if (by) { const line = el('span', null, 'fill-tags'); line.append(el('span', `이은 쪽 ${by}`, 'ui-tag')); node.append(line); }
      if (part.open) { node.type = 'button'; node.addEventListener('click', () => leave(() => open({table:part.table, key:row.key}))); }
      item.append(node);
      const hand = hands(part.table, part.columns, row);
      if (hand) item.append(hand);
      const id = row.key?.join('-'), other = data.split?.of[id];
      if (part.table !== data.table && other && part.level) {
        const line = el('div', null, 'fill-ask');
        line.append(button(`${data.split.kind} ${data.split.answer}`, {small:true, onClick:() => write({kind:data.split.kind, a:id, b:other, answer:data.split.answer})}));
        item.append(line);
      }
      list.append(item);
    }
    return section(part.label, list, part.more && el('p', `최근 것부터 ${part.rows.length}건만 보여요.`, 'fill-day'));
  }

  // 둘이 같은지 묻는 것. 다른 것을 찾아 직접 이을 수도 있다
  function pairPart(data, pairs) {
    const key = data.row.key[0];
    const rows = pairs.rows.map(pair => {
      const node = el('div', null, 'fill-pair');
      for (const side of ['a', 'b']) {
        const there = pair[side + '_key'] !== key;
        const name = el(there ? 'button' : 'p', pair[side + '_title'], there ? 'fill-link' : null);
        if (there) { name.type = 'button'; name.addEventListener('click', () => leave(() => open({level:data.level, key:[pair[side + '_key']]}))); }
        node.append(name);
      }
      node.append(answers([{kind:pairs.kind, answers:pairs.answers, value:pair.answer, by:pair.by}], (_, value) => write({kind:pairs.kind, a:pair.a, b:pair.b, answer:value})));
      return node;
    });
    return section(pairs.kind, ...rows, button(`다른 ${data.label} 찾아 견주기`, {small:true, onClick:() => leave(() => search(data, pairs))}));
  }
  function search(data, pairs) {
    const mine = ++turn, key = data.row.key[0];
    const input = searchBox(data.label), list = el('ul', null, 'fill-list');
    let wait, last = 0;
    box.foot.replaceChildren(button('뒤로', {className:'ui-popup-start', onClick:() => void show()}));
    box.body.replaceChildren(input, list);
    async function find() {
      const now = ++last;
      try {
        const found = await call('rows', {level:data.level, q:input.value, offset:0});
        if (mine !== turn || now !== last) return;
        const rows = found.rows.filter(row => row.key[0] !== key);
        list.replaceChildren(...rows.map(row => {
          const item = el('li', null, 'fill-row');
          const node = el('div', null, 'fill-open'), title = el('span', null, 'fill-title');
          title.append(el('span', row.title), el('span', dayText(row.at), 'fill-day'));
          node.append(title, ...[tags(row)].filter(Boolean));
          item.append(node, answers([{kind:pairs.kind, answers:pairs.answers, value:null, by:null}], (_, value) => write({kind:pairs.kind, a:key, b:row.key[0], answer:value})));
          return item;
        }));
        if (!rows.length) list.append(empty('맞는 줄이 없어요.'));
        if (found.more) list.append(el('li', `${found.total.toLocaleString('ko-KR')}건 가운데 앞의 것만 보여요. 찾는 말을 적으면 좁혀져요.`, 'fill-day'));
      } catch (error) { if (mine === turn) notice.bad(reason(error, '찾지 못했어요. 다시 적어 주세요.')); }
    }
    input.addEventListener('input', () => { clearTimeout(wait); wait = setTimeout(find, 300); });
    input.addEventListener('keydown', event => { if (event.key === 'Enter') event.preventDefault(); });
    input.focus();
    void find();
  }
  // 적다 만 칸이 있으면 옮기기 전에 묻는다
  async function leave(go) {
    if (edits.some(edit => edit()) && !await box.ask('저장하지 않은 내용이 있어요. 옮길까요?', '옮기기')) return;
    go();
  }

  return {open, answer, dispose() { changed = false; turn++; box.close(); box.element.remove(); }};
}
