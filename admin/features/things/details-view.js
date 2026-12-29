// 상세정보(키와 값)를 보이고 적는 조각. 프로덕트 팝업의 '상세정보' 탭과 물건 팝업이 같이 쓴다. 모양은 things.css
import {button, el, field} from '../../design/ui.js';
import {writerName} from '../../design/badges.js';
import {findKey, misfitText, suggestKeys, valueText} from './things-model.js';

// 키와 값의 줄. 쓴 사람과 출처가 같은 것이 이어지면 맨 아래에 한 번만. onPress(값)가 있으면 누를 수 있다
export function detailRows(values, onPress) {
  return values.flatMap((one, i) => {
    const node = el(onPress ? 'button' : 'div', null, 'thing-fact'), next = values[i + 1];
    if (onPress) { node.type = 'button'; node.addEventListener('click', () => onPress(one)); }
    node.append(el('span', one.attribute.name), el('b', valueText(one)));
    if (next?.written_by === one.written_by && next.source_url === one.source_url) return [node];
    const by = el('small', null, 'thing-by');
    by.append(writerName(one.writer?.name ?? '', one.writer?.badge));
    if (one.source_url) {
      const link = el('a', new URL(one.source_url).hostname.replace(/^www\./, ''));
      Object.assign(link, {href:one.source_url, target:'_blank', rel:'noopener'});
      by.append(' · ', link);
    }
    return [node, by];
  });
}

// 하나를 적는 칸. editing(값)이 있으면 그 값을 고치고, 없으면 키부터 적는다.
// details(): 지금 읽어 둔 상세정보. first(): 먼저 뜨는 키. manage: '키 관리'를 누르면(없어도 된다).
// save(키의 이름, 값): 저장하고 다시 읽기. 값이 비면 지운다. onSaved(값): 저장한 뒤
export function detailForm({details, first, editing = null, manage, notice, save, onSaved}) {
  const node = el('div', null, 'thing-form'), key = el('input', null, 'control buy-typing'), value = el('input', null, 'control buy-typing');
  const found = el('div', null, 'ui-chips'), start = editing?.value ?? '';
  let busy = false;
  Object.assign(key, {maxLength:40, autocomplete:'off', name:'attribute'});
  Object.assign(value, {maxLength:500, autocomplete:'off', name:'value', value:start});
  const unitText = attribute => attribute?.unit ? ` (${attribute.unit})` : '';
  const valueField = field(editing ? editing.attribute.name + unitText(editing.attribute) : '값', value);
  const attribute = () => editing?.attribute ?? findKey(details(), key.value);
  function suggest() {
    const keys = attribute() ? [] : suggestKeys(details(), key.value, first()); // 있는 키를 다 쳤으면 사라진다
    found.replaceChildren(...keys.map(one => {
      const chip = el('button', one.name, 'ui-chip');
      chip.type = 'button';
      chip.addEventListener('click', () => { key.value = one.name; suggest(); value.focus(); });
      return chip;
    }));
    valueField.firstChild.textContent = '값' + unitText(attribute());
  }
  key.addEventListener('input', suggest);
  const actions = el('div', null, 'thing-actions');
  if (editing?.mine) actions.append(button('지우기', {className:'button-quiet', onClick:() => void send('')}));
  if (!editing && manage) actions.append(button('키 관리', {className:'button-quiet', onClick:manage}));
  actions.append(button('저장', {primary:true, submit:true}));
  node.append(...editing ? [] : [field('키', key), found], valueField, actions);
  if (!editing) suggest();

  async function send(text) {
    if (busy) return;
    busy = true;
    notice.busy('저장 중…');
    try {
      await save(attribute()?.name ?? key.value.trim(), text);
    } catch (error) {
      busy = false;
      notice.endUndo(); // 떠 있던 되돌리기가 안내를 가리지 않게
      const misfit = error.code === 'PT422' && attribute();
      notice.bad(misfit ? misfitText(misfit) : '저장하지 못했어요. 다시 눌러 주세요.');
      return;
    }
    notice.clear('busy');
    onSaved(text);
  }
  return {
    element:node,
    changed:() => Boolean(key.value.trim()) || value.value.trim() !== start,
    refresh() { if (!editing) suggest(); },
    focus:() => (editing ? value : key).focus({preventScroll:true}),
    submit() {
      const text = value.value.trim();
      if (!editing && !key.value.trim()) { key.focus(); return; }
      if (!text) { value.focus(); return; }
      return send(text);
    },
  };
}
