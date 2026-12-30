// 엔티티: 본문의 참조에 보일 이름과, [[ 목록에서 고를 것. 보관하지 않은 것을 한 번 읽고 화면에서 거른다.
import { matchesWords, searchWords } from '../../search.js';
import { entityName, useEntities } from '../../shared/post/entity-ref.js';

export function createEntities(client, onRead) {
  let all = new Map(), reading;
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
  // ready: 가장 나중에 시작한 읽기
  return {read, find, about, nameOf:entityName, get map() { return all; }, get ready() { return reading ?? read(); }};
}
