// 상세정보(키와 값). 표 purchase.attributes(한 줄 = 키 하나), product_attribute_values와 thing_attribute_values(한 줄 = 한 곳의 키 하나에 한 사람이 적은 값), category_attributes(한 줄 = 카테고리 하나에서 먼저 뜨는 키 하나).
export function attributeStore(client) {
  const purchase = () => client.schema('purchase'), soon = () => AbortSignal.timeout(10000);
  return {
    // {attributes, categories, products, things, writers}
    async read() {
      const {data, error} = await purchase().rpc('attribute_rows').abortSignal(soon());
      if (error) throw error;
      return data;
    },
    // table: 'product' | 'thing'. ids: 첫째에 적고 나머지의 옛 값은 지운다. value가 비면 지운다. 값을 키의 종류에 맞추고 기록을 남기는 것은 DB의 함수가 한다
    async save(table, ids, name, value) {
      const {error} = await purchase().rpc('set_attribute_value', {p_table:table, p_ids:ids, p_name:name, p_value:value}).abortSignal(soon());
      if (error) throw error;
    },
  };
}
