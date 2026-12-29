// hojin-dw의 창구(edge function)를 작업공간 로그인으로 부른다. 주소와 로그인 확인은 여기에만 둔다.
// signal은 AbortSignal을 주는 함수다. 로그인을 확인한 뒤에 불러서, 제한 시간이 그때부터 간다.
const BASE = 'https://fdlkifewgzkaadplfxmp.supabase.co/functions/v1/';
export const functionUrl = name => BASE + name;

export async function accessToken(client) {
  const {data} = await client.auth.getSession();
  return data?.session?.access_token;
}

// 답을 그대로 준다. body가 없으면 본문과 Content-Type을 보내지 않는다.
export const post = (url, token, {signal, body}) => fetch(url, {method:'POST', cache:'no-store', signal:signal(),
  headers:{Authorization:'Bearer ' + token, ...body && {'Content-Type':'application/json'}}, ...body && {body:JSON.stringify(body)}});

// 읽기만 하는 창구. 실패하면 '이름 상태번호' 오류를 던진다. missing: 로그인이 없을 때의 오류 글
export async function readFunction(client, name, {signal, body, missing = 'no session'}) {
  const token = await accessToken(client);
  if (!token) throw new Error(missing);
  const response = await post(functionUrl(name), token, {signal, body});
  if (!response.ok) throw new Error(name + ' ' + response.status);
  return response.json();
}

// 까닭을 code로 알려 주는 창구. 로그인이 없으면 auth, 답에 까닭이 없으면 query. message: 답에서 오류 글을 고르는 함수
export async function askFunction(client, url, {signal, body, message}) {
  const token = await accessToken(client);
  if (!token) throw Object.assign(new Error('no session'), {code:'auth'});
  const response = await post(url, token, {signal, body});
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw Object.assign(new Error(message?.(result) ?? 'request ' + response.status), {code:result.error ?? 'query'});
  return result;
}
