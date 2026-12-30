// 새 엔티티 창: [[ 목록의 '새 엔티티 등록'에서 연다. 이름, 유형, 별칭을 정해 등록하거나 이미 있는 것을 고른다.
import { button, chips, el, field } from '../../design/ui.js';
import { popup } from '../../design/popup.js';
import { entityKindName, entityKindNames } from '../../shared/post/entity-ref.js';

// name: [[ 뒤에 적은 글자. find(글자): 이미 있는 것들. save({name, kind, aliases}): 저장한 줄, 못 하면 null
// done(고르거나 만든 엔티티, 그만두면 null). 돌려주는 값: 창
export function entityForm({name, find, save, done}) {
  let kind = 'service', aliases = [], picked = null;
  const box = popup({title:'새 엔티티', className:'entity-form', changed:() => !picked && (input.value !== name || kind !== 'service' || aliases.length > 0 || another.value.trim() !== ''),
    onSubmit:() => void submit(), onClose() { box.element.remove(); done(picked); }});
  const finish = entity => { picked = entity; box.close(); };
  // 한글 조합을 끝내는 Enter는 저장도 별칭 더하기도 아니다
  const composing = event => event.key === 'Enter' && (event.isComposing || event.keyCode === 229);

  const input = el('input', null, 'control');
  input.value = name;
  input.autocomplete = 'off';
  input.addEventListener('keydown', event => { if (composing(event)) event.preventDefault(); });
  const found = el('div', null, 'ui-field'), list = el('div', null, 'post-choices');
  found.append(el('span', '이미 있는 엔티티'), list);
  const drawFound = () => {
    const rows = find(input.value).slice(0, 5);
    found.hidden = !rows.length;
    list.replaceChildren(...rows.map(entity => {
      const row = el('button', null, 'post-choice');
      row.type = 'button';
      row.append(el('span', entity.name), el('small', [entityKindName(entity.kind), entity.description].filter(Boolean).join(' · ')));
      row.addEventListener('click', () => finish(entity));
      return row;
    }));
  };
  input.addEventListener('input', drawFound);

  const kinds = chips(Object.entries(entityKindNames).map(([value, label]) => ({value, label})), {selected:kind, label:'유형', onChange:value => { kind = value; }});
  const kindField = el('div', null, 'ui-field');
  kindField.append(el('span', '유형'), kinds.element);

  const tags = el('div', null, 'ui-chips'), another = el('input', null, 'control');
  another.placeholder = '별칭 추가';
  another.autocomplete = 'off';
  another.setAttribute('aria-label', '별칭 추가');
  const drawAliases = () => {
    tags.hidden = !aliases.length;
    tags.replaceChildren(...aliases.map(alias => {
      const chip = el('button', alias + ' ✕', 'ui-chip');
      chip.type = 'button';
      chip.setAttribute('aria-label', `별칭 ${alias} 빼기`);
      chip.addEventListener('click', () => { aliases = aliases.filter(one => one !== alias); drawAliases(); another.focus(); });
      return chip;
    }));
  };
  const addAlias = () => {
    const alias = another.value.trim();
    another.value = '';
    if (alias && !aliases.includes(alias)) { aliases.push(alias); drawAliases(); }
  };
  another.addEventListener('keydown', event => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    if (!composing(event)) addAlias();
  });
  const aliasField = el('div', null, 'ui-field');
  aliasField.append(el('span', '별칭'), tags, another);

  async function submit() {
    addAlias(); // 적어 두고 Enter를 치지 않은 별칭도 넣는다
    if (!input.value.trim()) { input.focus(); return; }
    box.setBusy(true);
    const made = await save({name:input.value.trim(), kind, aliases});
    box.setBusy(false);
    if (!box.isOpen) return;
    if (made) finish(made); else drawFound(); // 답만 못 받았으면 '이미 있는 엔티티'에 보인다
  }
  box.body.append(field('이름', input), found, kindField, aliasField);
  box.foot.append(button('취소', {onClick:() => box.requestClose()}), button('등록', {primary:true, submit:true}));
  drawFound();
  drawAliases();
  box.open(input);
  return box;
}
