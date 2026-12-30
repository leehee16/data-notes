// 글 카테고리. 표 blog.categories(한 줄 = 카테고리 하나)를 읽고, 고르는 칸과 관리 창을 만든다. 창은 프로덕트 카테고리, 글 태그와 같이 쓴다.
import { nameList } from '../../design/name-list.js';
import { pick } from '../../design/ui.js';
import { parseTags } from './draft-taxonomy.js';
import { postTags, replaceTag, sameTag } from './tags.js';
import { productCategories, usedCategories } from '../purchase/product-categories.js';
import { workEpics } from './epics.js';

const makeNew = 'new'; // 고르는 칸의 마지막 줄

// 목록과, 관리 창(design/name-list.js)에 넣을 탭 names. onRead(): 읽을 때마다. onChange(): 창에서 바꾼 뒤. onMoved(없어진 id, 받은 id 또는 null): 합치거나 지운 뒤
export function postCategories(client, {onRead, onChange, onMoved} = {}) {
  let list = [], loaded = false, failed = false;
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
    onRead?.();
    return !failed;
  }
  const remove = (id, into = null) => ({abortSignal:signal => client.schema('blog').rpc('remove_category', {p_id:id, p_into:into}).abortSignal(signal).then(result => {
    if (!result.error) onMoved?.(id, into);
    return result;
  })});
  const names = {
    value:'post', label:'글 카테고리', word:'카테고리', unit:'편', maxLength:40, items:() => list,
    async read() { if (!await read()) throw new Error('not read'); },
    async reload() { if (await read()) onChange?.(); },
    add:name => table().insert({name}),
    rename:(id, name) => table().update({name}).eq('id', id).select('id'),
    order:ids => client.schema('blog').rpc('order_categories', {p_ids:ids}),
    remove:id => remove(id),
    merge:remove,
    askRemove:({name, count}) => `'${name}' 카테고리를 지울까요?` + (count ? ` 글 ${count}편은 그대로 남아요.` : ''),
    askMerge:(from, into) => `'${into.name}'에 합칠까요?` + (from.count ? ` 글 ${from.count}편이 옮겨 가요.` : ''),
  };
  return {names, read, get list() { return list; }, get loaded() { return loaded; }, get failed() { return failed; }};
}

// onTagMoved(옛 이름, 새 이름 또는 null): 태그 이름이 바뀌거나 없어진 뒤
// canManage: 새 카테고리를 만들 수 있는 계정인지
export function mountCategories(client, {notice, canManage, onChange, onMoved, onTagMoved}) {
  const picks = new Set();
  const posts = postCategories(client, {onChange, onRead() { for (const draw of picks) draw(); }, onMoved(id, into) {
    for (const draw of picks) draw(id, into);
    onMoved?.(id, into);
  }});
  const stop = new AbortController();
  const products = productCategories(client, {used:usedCategories(client, stop.signal)});
  const tagFields = new Set();
  const tags = postTags(client, {onChange, onMoved(from, to) {
    for (const move of tagFields) move(from, to);
    onTagMoved?.(from, to);
  }});
  const epics = workEpics(client);
  const box = nameList({title:'카테고리·태그', notice, lists:[posts.names, products.names, epics.names, tags.names]});

  // 카테고리 하나를 고르는 칸. control에 이미 있는 select를 주면 그것을 쓴다. onPick(): 고르거나 새로 만들었을 때
  function categoryPick({control = pick([]), onPick} = {}) {
    let value = '';
    const option = (key, text) => Object.assign(document.createElement('option'), {value:key, textContent:text});
    function draw(gone, into) {
      const {list, loaded, failed} = posts;
      if (gone && value === gone) value = into ?? '';
      const known = !value || list.some(({id}) => id === value);
      if (loaded && !known) value = ''; // 다른 곳에서 지운 카테고리
      control.replaceChildren(option('', '카테고리 없음'), ...list.map(({id, name}) => option(id, name)),
        ...(known || loaded ? [] : [option(value, failed ? '불러오지 못했어요' : '불러오는 중…')]), ...(canManage ? [option(makeNew, '새 카테고리')] : []));
      control.value = value;
    }
    control.addEventListener('change', () => {
      if (control.value !== makeNew) { value = control.value; onPick?.(); return; }
      control.value = value;
      box.open('post', name => {
        const made = name && posts.list.find(one => one.name === name);
        if (!made) return;
        value = control.value = made.id;
        onPick?.();
      });
    });
    picks.add(draw);
    draw();
    return {control, get value() { return value || null; }, set value(next) { value = next ?? ''; draw(); }};
  }
  // 태그를 쉼표로 적는 칸. 이름이 바뀌면 적혀 있던 것도 바꾼다. value: 태그 이름 목록
  function tagField(control) {
    const get = () => tags.known(parseTags(control.value)), set = list => { control.value = (list ?? []).join(', '); };
    tagFields.add((from, to) => { if (parseTags(control.value).some(tag => sameTag(tag, from))) set(replaceTag(parseTags(control.value), from, to)); });
    return {control, get value() { return get(); }, set value(list) { set(list); }};
  }
  // 태그를 못 읽어도 글을 쓰고 고르는 데는 지장이 없어 알리지 않는다
  const read = async () => (await Promise.all([posts.read(), tags.read().catch(() => {})]))[0];
  return {element:box.element, read, categoryPick, tagField, open:() => box.open('post'), openTags:() => box.open('tag'), close:box.close, dispose() { stop.abort(); box.close(); }, get list() { return posts.list; }};
}
