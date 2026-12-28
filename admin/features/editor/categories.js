// 글 카테고리. 표 blog.categories(한 줄 = 카테고리 하나)를 읽고, 관리 창과 고르는 칸을 만든다.
import { nameList } from '../../design/name-list.js';
import { pick } from '../../design/ui.js';

const makeNew = 'new'; // 고르는 칸의 마지막 줄

// onChange(): 목록에서 이름·순서가 바뀐 뒤. onMoved(없어진 id, 받은 id 또는 null): 합치거나 지운 뒤
export function mountCategories(client, {notice, onChange, onMoved}) {
  let list = [], loaded = false, failed = false;
  const picks = new Set();
  const table = () => client.schema('blog').from('categories');
  const must = ({data, error}) => { if (error) throw error; return data; };
  // 휴지통의 글은 세지 않는다
  async function read() {
    try {
      const rows = must(await table().select('id,name,drafts(count)').is('drafts.trashed_at', null).order('position').order('name'));
      list = rows.map(({id, name, drafts}) => ({id, name, count:drafts[0].count}));
      loaded = true;
      failed = false;
    } catch { failed = true; }
    for (const draw of picks) draw();
    return !failed;
  }
  const remove = (id, into = null) => ({abortSignal:signal => client.schema('blog').rpc('remove_category', {p_id:id, p_into:into}).abortSignal(signal).then(result => {
    if (!result.error) {
      for (const draw of picks) draw(id, into);
      onMoved?.(id, into);
    }
    return result;
  })});
  const box = nameList({
    word:'카테고리', maxLength:40, notice, items:() => list,
    async reload() { if (await read()) onChange?.(); },
    add:name => table().insert({name}),
    rename:(id, name) => table().update({name}).eq('id', id).select('id'),
    order:ids => client.schema('blog').rpc('order_categories', {p_ids:ids}),
    remove:id => remove(id),
    merge:remove,
    askRemove:({name, count}) => `'${name}' 카테고리를 지울까요?` + (count ? ` 글 ${count}편은 그대로 남아요.` : ''),
    askMerge:(from, into) => `'${into.name}'에 합칠까요?` + (from.count ? ` 글 ${from.count}편이 옮겨 가요.` : ''),
  });

  // 카테고리 하나를 고르는 칸. control에 이미 있는 select를 주면 그것을 쓴다. onPick(): 고르거나 새로 만들었을 때
  function categoryPick({control = pick([]), onPick} = {}) {
    let value = '';
    const option = (key, text) => Object.assign(document.createElement('option'), {value:key, textContent:text});
    function draw(gone, into) {
      if (gone && value === gone) value = into ?? '';
      const known = !value || list.some(({id}) => id === value);
      if (loaded && !known) value = ''; // 다른 곳에서 지운 카테고리
      control.replaceChildren(option('', '카테고리 없음'), ...list.map(({id, name}) => option(id, name)),
        ...(known || loaded ? [] : [option(value, failed ? '불러오지 못했어요' : '불러오는 중…')]), option(makeNew, '새 카테고리'));
      control.value = value;
    }
    control.addEventListener('change', () => {
      if (control.value !== makeNew) { value = control.value; onPick?.(); return; }
      control.value = value;
      box.open(name => {
        const made = name && list.find(one => one.name === name);
        if (!made) return;
        value = control.value = made.id;
        onPick?.();
      });
    });
    picks.add(draw);
    draw();
    return {control, get value() { return value || null; }, set value(next) { value = next ?? ''; draw(); }};
  }
  return {element:box.element, read, categoryPick, open:() => { box.open(); void read().then(ok => { if (ok) box.draw(); }); }, close:box.close, get list() { return list; }};
}
