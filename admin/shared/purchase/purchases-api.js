// 기록 DB의 창구(edge function data-fill). 작업공간 로그인으로 부른다.
// 읽기(read, categories, asks, line, changes)는 주인과 프로덕트·물건 보기를 받은 계정, 적기는 주인만. 로그인이 틀리면 401 auth, 권한이 없으면 403 forbidden
//   read → {lines, products, things}
//   changes {before} → {changes, more}: 바꾼 기록. 최근 것부터, before는 이어 읽을 번호
//   add_category {name, parent} → {category, categories, change, state}: 표준 분류의 한 갈래 아래에 카테고리 만들기
//   save {answers} / split {order_id, line_no} / same {a, b, answer} / undo {change} → {change, state}
// 주문의 값은 edge function purchase-orders가 준다: 번호, 금액, 모든 줄, 결제, 배송, 기록이 온 곳
import {askFunction, functionUrl} from '../warehouse.js';

const FILL = functionUrl('data-fill');
export const ORDERS = functionUrl('purchase-orders');

export function createApi(client, signal, url = FILL) {
  return async function call(op, body = {}) {
    return askFunction(client, url, {signal:() => AbortSignal.any([signal, AbortSignal.timeout(30000)]), body:{op, ...body}});
  };
}

const reasons = {
  auth:'로그인이 풀렸어요. 다시 로그인해 주세요.',
  forbidden:'이 계정에는 권한이 없어요.', // 로그인은 살아 있다. 보기만 받은 계정이 적으려 했거나 보기가 꺼진 것
  exists:'그 아래에 같은 이름의 카테고리가 이미 있어요.',
  changed:'그사이 기록이 바뀌어서 새로 읽었어요. 다시 눌러 주세요.',
};
export const reason = (error, otherwise) => reasons[error.code] ?? otherwise;
