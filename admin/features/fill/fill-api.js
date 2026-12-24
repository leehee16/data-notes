// 기록 DB의 창구. 작업공간 로그인으로 부른다.
const URL = 'https://fdlkifewgzkaadplfxmp.supabase.co/functions/v1/data-fill';

export function createApi(client, signal) {
  return async function call(op, body = {}) {
    const {data} = await client.auth.getSession();
    const token = data?.session?.access_token;
    if (!token) throw Object.assign(new Error('no session'), {code:'auth'});
    const response = await fetch(URL, {method:'POST', cache:'no-store', signal:AbortSignal.any([signal, AbortSignal.timeout(30000)]),
      headers:{Authorization:'Bearer ' + token, 'Content-Type':'application/json'}, body:JSON.stringify({op, ...body})});
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw Object.assign(new Error('data-fill ' + response.status), {code:result.error ?? 'query'});
    return result;
  };
}

const reasons = {
  auth:'로그인이 풀렸어요. 다시 로그인해 주세요.',
  changed:'그사이 이 줄이 바뀌었어요. 새로고침하고 다시 해 주세요.',
  value:'이 칸에 넣을 수 없는 값이에요. 고쳐서 다시 저장해 주세요.',
  counted:'남은 개수를 적은 쪽은 개수를 비운 뒤에 이을 수 있어요.',
};
export const reason = (error, otherwise) => reasons[error.code] ?? otherwise;
