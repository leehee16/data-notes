// 속성(항목과 내용)을 자유롭게 적는 줄들. 프로덕트 팝업의 프로덕트 탭과 물건 팝업의 물건 탭이 같이 쓴다. 모양은 things.css
// +를 누르면 빈 줄이 하나 생기고, 칸을 벗어나거나 Enter를 누르면 저장한다. 내용에는 글을 적거나 파일을 넣는다.
import {addButton, el, icon} from '../../design/ui.js';
import {writerName} from '../../design/badges.js';
import {clip, heldChips} from '../../files.js';
import {findKey, sameKey, suggestKeys} from './things-model.js';

// 보기만 하는 줄. 적는 줄과 같은 순서
export const attributeFacts = (values, files) => values.map(one => {
  const node = el('div', null, 'attr-fact');
  node.append(el('span', one.attribute.name), ...one.value ? [el('b', one.value)] : [], ...one.files.length ? [files.chips(one.files)] : []);
  return node;
});

// table: 'product' | 'thing'. id(): 새로 적을 번호. values(): 지금의 속성. details(): 읽어 둔 것 모두. first(): 먼저 뜨는 항목
// reload(): 다시 읽기. onSaved(): 저장한 뒤 화면 그리기. remember(글, 되돌리기): 되돌리기를 띄운다. manage: '항목 관리'를 누르면(없어도 된다)
export function attributeRows({table, id, store, files, notice, values, details, first, reload, onSaved, remember, manage}) {
  const element = el('section', null, 'attr'), head = el('div', null, 'attr-head'), list = el('div'), plus = addButton('속성 추가');
  head.append(el('h3', '속성'), plus);
  element.append(head, list);
  let rows = [], working = Promise.resolve();
  const focused = row => row.element.contains(document.activeElement);
  const idsOf = one => [...new Set([id(), ...one?.ids ?? []])];

  function input(label, maxLength) {
    const node = el('input', null, 'control buy-typing');
    Object.assign(node, {maxLength, placeholder:label, autocomplete:'off'});
    node.setAttribute('aria-label', label);
    return node;
  }
  function make(one = null) {
    const row = {one, held:[], element:el('div', null, 'attr-row'), name:input('항목', 40), value:input('내용', 500), chips:el('div', null, 'attr-files'), hints:el('div', null, 'ui-chips attr-hints'), by:el('small', null, 'attr-by')};
    const cell = el('div', null, 'attr-value');
    row.clip = clip(picked => { row.held.push(...picked); fill(row); void commit(row); }, tooBig);
    row.cross = el('button', null, 'attr-cross');
    row.cross.type = 'button';
    row.cross.append(icon('close'));
    row.cross.addEventListener('click', () => remove(row));
    cell.append(row.chips, row.value, row.clip);
    row.element.append(row.name, cell, row.cross, row.hints, row.by);
    row.name.addEventListener('input', () => hint(row));
    row.value.addEventListener('input', () => { row.clip.hidden = Boolean(row.value.value); });
    for (const node of [row.name, row.value]) node.addEventListener('change', () => void commit(row));
    row.name.addEventListener('keydown', event => { if (enter(event)) (row.value.hidden ? row.name.blur() : row.value.focus()); });
    row.value.addEventListener('keydown', event => { if (enter(event)) row.value.blur(); });
    if (one) { row.name.value = one.attribute.name; row.value.value = one.value; }
    fill(row);
    list.append(row.element);
    rows.push(row);
    return row;
  }
  const enter = event => { if (event.key !== 'Enter' || event.isComposing) return false; event.preventDefault(); return true; };
  const tooBig = big => notice.bad(`파일은 하나에 50MB까지 넣을 수 있어요. ${big.map(file => file.name).join(', ')}`);
  // 칸의 글은 건드리지 않고 나머지를 지금 값에 맞춘다
  function fill(row) {
    const kept = row.one?.files ?? [];
    row.chips.replaceChildren(...kept.length ? [files.chips(kept)] : [], ...row.held.length ? [heldChips(row.held)] : []);
    row.value.hidden = Boolean(kept.length || row.held.length) && !row.value.value;
    row.clip.hidden = Boolean(row.value.value);
    row.cross.setAttribute('aria-label', (row.name.value || '빈 줄') + ' 지우기');
    row.cross.hidden = Boolean(row.one && !row.one.mine && !kept.length); // 다른 사람이 적은 것만 있으면 지울 것이 없다
    row.by.replaceChildren(...row.one?.value && !row.one.mine ? [writerName(row.one.writer?.name ?? '', row.one.writer?.badge), ...source(row.one.source_url)] : []);
    hint(row);
    void files.show(row.chips);
  }
  function source(url) {
    if (!url) return [];
    const link = el('a', new URL(url).hostname.replace(/^www\./, ''));
    Object.assign(link, {href:url, target:'_blank', rel:'noopener'});
    return [' · ', link];
  }
  // 빈 줄에는 카테고리의 항목이 뜨고, 치는 동안에는 맞는 것만
  function hint(row) {
    const typed = row.name.value, used = new Set(rows.map(other => other.one?.attribute_id));
    const keys = row.one || findKey(details(), typed) ? [] : suggestKeys(details(), typed, first()).filter(one => !used.has(one.attribute_id));
    const more = !row.one && manage && !typed ? [chip('항목 관리', manage, 'buy-link')] : [];
    row.hints.replaceChildren(...keys.map(one => chip(one.name, () => { row.name.value = one.name; hint(row); if (row.held.length || row.value.value) void commit(row); else row.value.focus(); }, 'ui-chip')), ...more);
  }
  function chip(text, onClick, className) {
    const node = el('button', text, className);
    node.type = 'button';
    node.addEventListener('click', onClick);
    return node;
  }

  // 지금 읽은 것에 맞춘다. 쓰는 중인 줄은 그대로 두고, 저장 전인 줄은 남긴다
  function sync() {
    const now = values();
    for (const row of rows.filter(one => one.one)) {
      const one = now.find(other => other.attribute_id === row.one.attribute_id);
      if (!one) { drop(row); continue; }
      row.one = one;
      if (!focused(row) && !row.busy) { row.name.value = one.attribute.name; row.value.value = one.value; fill(row); }
    }
    for (const one of now) if (!rows.some(row => row.one?.attribute_id === one.attribute_id)) make(one);
    for (const row of rows.filter(one => !one.one)) { list.append(...list.lastChild === row.element ? [] : [row.element]); hint(row); }
  }
  function drop(row) { rows = rows.filter(one => one !== row); row.element.remove(); }

  // 차례대로 하나씩. work는 되돌릴 것들을 돌려준다
  function run(busy, work, row = null) {
    const done = working.then(async () => {
      if (row) row.busy = true;
      notice.busy(busy);
      try { await work(); notice.clear('busy'); return true; }
      catch (error) {
        notice.endUndo();
        notice.bad(error.code === 'PT409' ? '같은 항목이 이미 있어요.' : '저장하지 못했어요. 다시 적어 주세요.');
        return false;
      } finally { if (row) row.busy = false; }
    });
    working = done;
    return done;
  }
  async function refresh() { await reload(); sync(); onSaved(); }
  const offer = (text, backs) => remember(text, () => void run('되돌리는 중…', async () => { for (const back of [...backs].reverse()) await back(); await refresh(); }));

  function commit(row) {
    if (!rows.includes(row)) return;
    const name = row.name.value.trim(), text = row.value.value.trim(), held = [...row.held];
    if (!name) { if (row.one) row.name.value = row.one.attribute.name; return; } // 이름을 적으면 그때 저장한다
    if (rows.some(other => other !== row && other.one && (sameKey(other.one.attribute.name, name) || other.one.attribute_id === findKey(details(), name)?.attribute_id))) {
      notice.bad(`'${name}' 항목이 이미 있어요.`);
      if (row.one) row.name.value = row.one.attribute.name;
      return;
    }
    const changed = () => ({renamed:row.one && findKey(details(), name)?.attribute_id !== row.one.attribute_id, retold:text !== (row.one?.value ?? '')});
    if (!held.length && !changed().renamed && !changed().retold) return;
    return run(held.length ? '올리는 중…' : '저장 중…', async () => {
      const {renamed, retold} = changed(), before = row.one, ids = idsOf(before), backs = [];
      if (renamed) {
        await store.rename(table, ids, before.attribute_id, name);
        backs.push(async () => { const now = values().find(one => one.attribute_id === findKey(details(), name)?.attribute_id); if (now) await store.rename(table, idsOf(now), now.attribute_id, before.attribute.name); });
      }
      if (retold) {
        await store.save(table, ids, name, text);
        backs.push(() => store.save(table, ids, name, before?.mine ? before.value : ''));
      }
      if (held.length) {
        const added = [];
        for (const file of held) added.push((await files.add(file)).id);
        await store.attach(table, ids, name, added);
        row.held = row.held.filter(file => !held.includes(file));
        backs.push(() => store.attach(table, ids, name, added, false));
      }
      await reload();
      row.one = values().find(one => one.attribute_id === findKey(details(), name)?.attribute_id) ?? row.one;
      sync();
      fill(row);
      onSaved();
      if (backs.length) offer(!text && retold && !held.length ? '지웠어요' : '저장했어요', backs);
    }, row);
  }
  function remove(row) {
    const {one} = row;
    if (!one) { drop(row); return; }
    void run('지우는 중…', async () => {
      const ids = idsOf(one), {name} = one.attribute, attached = one.files.map(file => file.id), backs = [];
      if (one.mine) { await store.save(table, ids, name, ''); backs.push(() => store.save(table, ids, name, one.value)); }
      if (attached.length) { await store.attach(table, ids, name, attached, false); backs.push(() => store.attach(table, ids, name, attached)); }
      await refresh();
      offer('지웠어요', backs);
    });
  }

  plus.addEventListener('click', () => {
    const row = rows.find(one => !one.one && !one.name.value && !one.held.length) ?? make();
    row.name.focus();
  });
  sync();
  return {
    element, sync,
    settled:() => working,
    changed:() => rows.some(row => row.held.length || !row.one && (row.name.value.trim() || row.value.value.trim())),
  };
}
