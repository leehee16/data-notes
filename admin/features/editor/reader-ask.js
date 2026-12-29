// 글 읽기의 질문 칸: 질문, 달린 답들, 그 자리에서 답을 쓰는 줄
import { button, el } from '../../design/ui.js';
import { grow, saveKey, textarea } from './reader-parts.js';

// writable(): 쓸 수 있는지. answersOf(자리): 달린 답의 요소들. save: reader.js의 저장
export function askElement(place, {writable, answersOf, save}) {
  const box = el('div', null, 'ask');
  const answers = el('div', null, 'ask-answers');
  place.list = () => {
    pen.hidden = !writable();
    answers.replaceChildren(...answersOf(place));
  };
  const pen = el('div', null, 'ask-line');
  const area = place.area = textarea(place.ask.question + ' 답', 'ask-pen');
  const submit = button('저장', {small:true});
  submit.hidden = true;
  const run = async () => {
    if (submit.disabled || !area.value.trim()) return;
    submit.disabled = true;
    const saved = await save(place, null, area.value);
    submit.disabled = false;
    if (!saved) return;
    place.list();
    answers.lastElementChild.dataset.fresh = '';
    area.value = '';
    submit.hidden = true;
    grow(area);
  };
  area.addEventListener('input', () => { submit.hidden = !area.value.trim(); grow(area); });
  saveKey(area, run);
  submit.addEventListener('click', run);
  pen.addEventListener('click', event => { if (event.target === pen) area.focus(); });
  pen.append(area, submit);
  place.list();
  box.append(el('p', place.ask.question, 'ask-question'), answers, pen);
  return box;
}
