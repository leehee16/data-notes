// 기록 DB의 창구(edge function data-fill). 작업공간 로그인으로 부른다.
//   read → {lines, products, things}. 줄마다 payments(결제수단 이름, 많이 낸 것부터)와 origins(주문 기록이 온 곳). 모르면 null
//   changes {before} → {changes, more}: 바꾼 기록. 최근 것부터, before는 이어 읽을 번호
//   save {answers} / split {order_id, line_no} / same {a, b, answer} / undo {change} → {change, state}
const FILL = 'https://fdlkifewgzkaadplfxmp.supabase.co/functions/v1/data-fill';

export function createApi(client, signal, url = FILL) {
  return async function call(op, body = {}) {
    const {data} = await client.auth.getSession();
    const token = data?.session?.access_token;
    if (!token) throw Object.assign(new Error('no session'), {code:'auth'});
    const response = await fetch(url, {method:'POST', cache:'no-store', signal:AbortSignal.any([signal, AbortSignal.timeout(30000)]),
      headers:{Authorization:'Bearer ' + token, 'Content-Type':'application/json'}, body:JSON.stringify({op, ...body})});
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw Object.assign(new Error('request ' + response.status), {code:result.error ?? 'query'});
    return result;
  };
}

const reasons = {
  auth:'로그인이 풀렸어요. 다시 로그인해 주세요.',
  changed:'그사이 기록이 바뀌어서 새로 읽었어요. 다시 눌러 주세요.',
};
export const reason = (error, otherwise) => reasons[error.code] ?? otherwise;
