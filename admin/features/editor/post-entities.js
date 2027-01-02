// 엔티티: 본문의 참조에 보일 이름과, [[ 목록에서 고르거나 새로 만드는 것. 보관하지 않은 것을 한 번 읽고 화면에서 거른다.
import { matchesWords, searchWords } from '../../search.js';
import { entityName, useEntities } from '../../shared/post/entity-ref.js';
import { entityForm } from './entity-form.js';

// DB의 이름 규칙에 걸리면 이유를 말한다. 23505의 말은 DB(blog.prepare_entity)가 겹친 이름을 담아 보낸다.
export const refusal = error => error?.code === '23505' ? error.message
  : error?.code === '23514' ? '이름과 별칭에는 [ ], 줄바꿈, 이어진 공백을 넣을 수 없어요.'
  : '등록하지 못했어요. 다시 눌러 주세요.';

// onRead(): 읽거나 만든 뒤. notice: 저장 상태를 알리는 말풍선(design/notice.js)
export function createEntities(client, onRead, notice) {
  let all = new Map(), reading, form = null;
  async function load() {
    const {data, error} = await client.schema('blog').from('entities').select('id,name,kind,description,aliases').is('archived_at', null).order('name').order('kind').order('id');
    if (error) return false;
    all = new Map(data.map(row => [row.id, row]));
    useEntities(all);
    onRead?.();
    return true;
  }
  const read = () => (reading = load());
  // 이름이나 별칭에 낱말이 모두 든 것. 규칙은 작업공간 검색(search.js)과 DB의 blog.search_entities와 같다.
  function find(text) {
    const words = searchWords(text);
    return words.length ? [...all.values()].filter(({name, aliases}) => matchesWords([name, ...aliases], words)) : [];
  }
  // 목록의 둘째 줄: 이름이 아니라 별칭으로 찾았으면 그 별칭, 그리고 설명
  function about({name, aliases, description}, text) {
    const words = searchWords(text);
    const alias = matchesWords([name], words) ? null : aliases.find(one => words.some(word => matchesWords([one], [word])));
    return [alias, description].filter(Boolean).join(' · ');
  }
  async function save(row) {
    notice.busy('저장 중…');
    const {data, error} = await client.schema('blog').from('entities').insert(row).select('id,name,kind,description,aliases').single();
    if (error || !data) {
      await read();
      notice.bad(refusal(error));
      return null;
    }
    notice.clear();
    all.set(data.id, data);
    onRead?.();
    return data;
  }
  // 새 엔티티 창을 연다. 고르거나 만든 것, 그만두면 null
  const register = name => new Promise(done => {
    form = entityForm({name, find, save, done:entity => { form = null; done(entity); }});
  });
  const cancel = () => form?.close();
  // ready: 가장 나중에 시작한 읽기
  return {read, find, about, register, cancel, nameOf:entityName, get map() { return all; }, get ready() { return reading ?? read(); }};
}
