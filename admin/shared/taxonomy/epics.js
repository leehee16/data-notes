// 작업일지의 에픽. 표 work.epic(한 줄 = 에픽 하나)을 읽고, 관리 창(design/name-list.js)에 넣을 탭 names를 만든다.
export function workEpics(client) {
  let list = [];
  const work = () => client.schema('work');
  async function read() {
    const {data, error} = await work().from('epic').select('id,name,task(count)').order('position').order('name');
    if (error) throw error;
    list = data.map(({id, name, task}) => ({id, name, count:task[0].count}));
  }
  const remove = (id, into = null) => work().rpc('remove_epic', {p_id:id, p_into:into});
  const names = {
    value:'epic', label:'에픽', word:'에픽', unit:'건', maxLength:40, items:() => list,
    read,
    reload:read,
    add:name => work().from('epic').insert({name}),
    rename:(id, name) => work().from('epic').update({name}).eq('id', id).select('id'),
    order:ids => work().rpc('order_epics', {p_ids:ids}),
    remove:id => remove(id),
    merge:remove,
    askRemove:({name, count}) => `'${name}' 에픽을 지울까요?` + (count ? ` 테스크 ${count}건은 그대로 남아요.` : ''),
    askMerge:(from, into) => `'${into.name}'에 합칠까요?` + (from.count ? ` 테스크 ${from.count}건이 옮겨 가요.` : ''),
  };
  return {names, read, get list() { return list; }};
}
