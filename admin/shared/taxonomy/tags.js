// 태그. 표 public.tag(한 줄 = 태그 하나)를 글, 프로덕트, 작업일지가 같이 쓰고, 화면은 뷰 blog.tags, purchase.tags, work.tags로 읽는다.
// 어느 한 곳에 붙이면 생기고 어디에도 안 붙으면 없어진다. 그래서 여기서는 만들지 않는다.
import { normalizeSearch } from './draft-taxonomy.js';

// 대소문자만 다르면 같은 태그다(DB의 blog.tag_key와 같은 셈)
export const sameTag = (one, other) => normalizeSearch(one) === normalizeSearch(other);
// 이름 목록에서 from을 to로 바꾼다. to가 비면 뺀다. 이미 to가 있으면 한 번만 남는다
export function replaceTag(tags, from, to) {
  const next = [];
  for (const tag of tags.map(tag => sameTag(tag, from) ? to : tag)) if (tag && !next.some(one => sameTag(one, tag))) next.push(tag);
  return next;
}

// 붙은 곳의 수를 말로. 없으면 ''
const places = ({posts, products, tasks}) => [posts && `글 ${posts}편`, products && `프로덕트 ${products}개`, tasks && `테스크 ${tasks}건`].filter(Boolean).join(', ');

// 목록과, 관리 창(design/name-list.js)에 넣을 탭 names. onChange(): 창에서 바꾼 뒤. onMoved(옛 이름, 새 이름 또는 null): 글마다 적힌 이름이 DB에서 바뀐 뒤
export function postTags(client, {onChange, onMoved} = {}) {
  let list = [];
  const table = () => client.schema('blog').from('tags');
  // 휴지통의 글은 세지 않는다. 붙은 곳이 많은 태그부터. 권한이 없는 곳의 수는 0이고, 읽기에 실패하면 수를 빼고 보이지 않는다
  async function read() {
    const [{data, error}, sold, done] = await Promise.all([table().select('id,name,draft_tags(drafts(trashed_at))'),
      client.schema('purchase').from('tags').select('tag_id,product_tags(product_number)'),
      client.schema('work').from('tags').select('id,task_tag(count)')]);
    const failed = error ?? sold.error ?? done.error;
    if (failed) throw failed;
    const products = new Map((sold.data ?? []).map(({tag_id, product_tags}) => [tag_id, product_tags?.length ?? 0]));
    const tasks = new Map((done.data ?? []).map(({id, task_tag}) => [id, task_tag?.[0]?.count ?? 0]));
    const total = one => one.posts + one.products + one.tasks;
    list = data.map(({id, name, draft_tags}) => {
      const one = {id, name, posts:draft_tags.filter(({drafts}) => drafts && !drafts.trashed_at).length, products:products.get(id) ?? 0, tasks:tasks.get(id) ?? 0};
      return {...one, note:places(one)};
    }).sort((a, b) => total(b) - total(a) || a.name.localeCompare(b.name, 'ko'));
  }
  const nameOf = id => list.find(one => one.id === id)?.name ?? null;
  // 저장되면 onMoved를 부른다
  const moving = (id, to, query) => ({abortSignal:signal => {
    const from = nameOf(id);
    return query.abortSignal(signal).then(result => {
      if (!result.error && from && (!Array.isArray(result.data) || result.data.length)) onMoved?.(from, to);
      return result;
    });
  }});
  const remove = (id, into = null) => moving(id, nameOf(into), client.schema('blog').rpc('remove_tag', {p_id:id, p_into:into}));
  const names = {
    value:'tag', label:'태그', word:'태그', maxLength:40, items:() => list, same:sameTag,
    read,
    async reload() { await read(); onChange?.(); },
    rename:(id, name) => moving(id, name, table().update({name}).eq('id', id).select('id')),
    remove:id => remove(id),
    merge:remove,
    askRemove:one => `'${one.name}' 태그를 지울까요?` + (places(one) ? ` ${places(one)}${places(one).endsWith('개') ? '는' : '은'} 그대로 남아요.` : ''),
    askMerge:(from, into) => `'${into.name}'에 합칠까요?` + (places(from) ? ` ${places(from)}${places(from).endsWith('개') ? '가' : '이'} 옮겨 가요.` : ''),
  };
  // known(이름들): 이미 있는 태그면 그 표기로 맞춘다
  return {names, read, known:tags => tags.map(tag => list.find(one => sameTag(one.name, tag))?.name ?? tag)};
}
