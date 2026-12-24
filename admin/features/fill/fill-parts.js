// 목록과 팝업이 같이 쓰는 조각: 칸과 값, 답 고르기, 꼬리표
import {el} from '../../design/ui.js';
import {facts, nextAnswer} from './fill-logic.js';

export function factList(columns, cells) {
  const items = facts(columns, cells);
  if (!items.length) return null;
  const node = el('span', null, 'fill-facts');
  for (const item of items) {
    const one = el('span', null, 'fill-fact');
    const value = el('span', item.text);
    if (item.blank) { one.dataset.blank = ''; value.setAttribute('aria-label', '비어 있음'); }
    one.append(el('span', item.label), value);
    if (item.by) one.append(el('span', item.by, 'ui-tag'));
    node.append(one);
  }
  return node;
}

// 다른 단계에서 정한 것, 답을 기다리는 짝, 걸린 점검
export function tags(row) {
  const words = [...row.near.map(item => `${item.kind} ${item.value}`), ...row.pairs.map(item => `${item.kind} · 답할 것 ${item.open}`), ...row.checks.map(item => item.check)];
  if (!words.length) return null;
  const node = el('span', null, 'fill-tags');
  node.append(...words.map(word => el('span', word, 'ui-tag')));
  return node;
}

// 답 고르기 줄. save(물은 것, 답) → 저장됐는지. 저장되는 동안 고른 것으로 먼저 보이고, 안 되면 되돌린다
export function answers(asks, save) {
  const node = el('div', null, 'fill-asks');
  for (const ask of asks) {
    const row = el('div', null, 'fill-ask');
    row.setAttribute('role', 'group');
    row.setAttribute('aria-label', ask.kind);
    const by = el('span', null, 'ui-tag');
    const buttons = ask.answers.map(value => {
      const node = el('button', value, 'ui-chip');
      node.type = 'button';
      node.addEventListener('click', async () => {
        const before = {value:ask.value, by:ask.by}, next = nextAnswer(ask, value);
        Object.assign(ask, {value:next, by:next === null ? null : '직접'});
        paint(true);
        if (!await save(ask, next)) Object.assign(ask, before);
        paint(false);
      });
      return node;
    });
    const paint = busy => {
      buttons.forEach((button, i) => { button.setAttribute('aria-pressed', String(ask.answers[i] === ask.value)); button.disabled = busy; });
      by.textContent = ask.by ?? '';
      by.hidden = !ask.by;
    };
    paint(false);
    row.append(el('span', ask.kind, 'fill-ask-name'), ...buttons, by);
    node.append(row);
  }
  return node;
}
