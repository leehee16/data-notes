// 프로덕트 태그. 표 purchase.tags(한 줄 = 태그 하나)와 purchase.product_tags(한 줄 = 프로덕트 번호 하나에 붙은 태그 하나). 글 태그와 목록이 따로다.
import {sameTag} from '../../shared/purchase/purchases-model.js';

export function productTags(client) {
  let list = []; // [{name, numbers}]
  const purchase = () => client.schema('purchase'), soon = () => AbortSignal.timeout(10000);
  const find = name => list.find(tag => sameTag(tag.name, name));
  return {
    get list() { return list; },
    find,
    async read() {
      const {data, error} = await purchase().from('tags').select('name,product_tags(product_number)').abortSignal(soon());
      if (error) throw error;
      list = data.map(({name, product_tags}) => ({name, numbers:product_tags.map(one => one.product_number)}));
    },
    // 화면에 먼저 보인다. 없던 이름이면 생기고, 붙은 곳이 없어지면 없어진다(DB의 함수와 같다)
    put(numbers, name, on) {
      const tag = find(name) ?? {name, numbers:[]}, rest = tag.numbers.filter(number => !numbers.includes(number));
      const next = {...tag, numbers:on ? [...rest, ...numbers] : rest};
      list = [...list.filter(one => one !== tag), ...next.numbers.length ? [next] : []];
    },
    async save(numbers, name, on) {
      const {error} = await purchase().rpc('set_product_tag', {p_numbers:numbers, p_name:name, p_on:on}).abortSignal(soon());
      if (error) throw error;
    },
  };
}
