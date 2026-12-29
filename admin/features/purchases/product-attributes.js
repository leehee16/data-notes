// 프로덕트 팝업에서 적는 속성: 읽어 둔 것, 적는 줄들, 항목 관리 창. 물건 화면의 부품을 쓴다.
import {createFiles} from '../../files.js';
import {attributeStore} from '../../shared/attributes/attributes.js';
import {attributeRows} from '../../shared/attributes/attribute-rows.js';
import {categoryKeys} from '../../shared/attributes/category-keys.js';
import {PRODUCT, connectDetails, firstKeys} from '../../shared/attributes/things-model.js';
import {tagNumber} from '../../shared/purchase/purchases-model.js';

// data(): 지금 읽어 둔 구매. shown(): 지금 열린 창의 상태. remember({text, back}): 되돌리기를 띄운다. redraw(): 화면 다시 그리기
export function productAttributes({client, categories, notice, data, shown, remember, redraw}) {
  const store = attributeStore(client), files = createFiles(client);
  let written = null, details = null, keyManager = null;
  const read = () => store.read().then(rows => { written = rows; });
  // 구매를 새로 읽으면 속성도 새 프로덕트에 다시 잇는다
  const connect = () => { details = connectDetails(data(), written); };
  // 프로덕트의 속성을 적는 줄들
  const rowsOf = id => {
    const product = () => data().productById.get(id); // 저장이 끝나면 data가 새것이 된다
    return attributeRows({
      table:PRODUCT, id:() => tagNumber(data(), product()), store, files, notice, values:() => details.byProduct.get(id) ?? [], details:() => details,
      first:() => product() ? firstKeys(details, product(), categories.above(product().category)) : [], reload:readDetails, onSaved() {}, manage:() => manageKeys(product()),
      remember(text, back) { remember({text, back}); },
    });
  };
  async function readDetails() {
    written = await store.read();
    details = connectDetails(data(), written);
  }
  function manageKeys({category}) {
    keyManager = categoryKeys(client, {
      notice, line:categories.above(category), nameOf:categories.text, details:() => details,
      async reload() { await readDetails(); shown()?.rows?.sync(); redraw(); },
      onClosed() { keyManager = null; },
    });
  }
  return {read, connect, rowsOf, details:() => details, close() { keyManager?.close(); }};
}
