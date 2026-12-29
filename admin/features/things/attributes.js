// 속성(항목과 내용). 표 purchase.attributes(한 줄 = 항목 하나), product_attribute_values와 thing_attribute_values(한 줄 = 한 곳의 항목 하나에 한 사람이 적은 내용),
// product_files와 thing_files(한 줄 = 한 곳의 항목 하나에 붙인 파일 하나), category_attributes(한 줄 = 카테고리 하나에서 먼저 뜨는 항목 하나).
export function attributeStore(client) {
  const call = async (name, body) => {
    const {data, error} = await client.schema('purchase').rpc(name, body).abortSignal(AbortSignal.timeout(10000));
    if (error) throw error;
    return data;
  };
  return {
    // {attributes, categories, products, things, product_files, thing_files, writers}
    read:() => call('attribute_rows'),
    // table: 'product' | 'thing'. ids: 첫째에 적고 나머지의 옛 내용은 지운다. value가 비면 지운다. 바꾼 기록은 DB의 함수가 남긴다
    save:(table, ids, name, value) => call('set_attribute_value', {p_table:table, p_ids:ids, p_name:name, p_value:value}),
    rename:(table, ids, from, name) => call('rename_attribute', {p_table:table, p_ids:ids, p_from:from, p_name:name}),
    attach:(table, ids, name, files, on = true) => call('set_attribute_files', {p_table:table, p_ids:ids, p_name:name, p_files:files, p_on:on}),
  };
}
