// 글의 데이터 상자에 적은 쿼리를 실행한다. 실행은 hojin-dw의 함수 run-query가 주인 로그인으로만 한다.
// 글을 쓰는 동안에는 '실행'을 눌러야 실행한다. 읽기와 공개에서는 주인이 저장한 쿼리만 저절로 실행하고, 에이전트가 쓴 것은 '실행'을 눌러야 한다.
import { dataQuery } from './blocks.js';

const RUN = 'https://fdlkifewgzkaadplfxmp.supabase.co/functions/v1/run-query';
const reasons = {
  auth:'로그인이 풀렸어요. 다시 로그인해 주세요.',
  owner:'이 계정은 쿼리를 실행할 수 없어요.',
  select:'select나 with로 시작하는 쿼리만 실행할 수 있어요.',
  many:'결과가 500줄을 넘어요. limit을 붙여 주세요.',
  slow:'10초가 넘게 걸려서 멈췄어요.',
};
export const queryProblem = error => reasons[error.code] ?? (error.code === 'sql' ? `쿼리를 실행하지 못했어요: ${error.message}` : '쿼리를 실행하지 못했어요. 잠시 뒤에 다시 해 주세요.');

// 글의 문단들([{position, content, saved_by}]) → 쿼리들. n은 글에서 몇 번째 문단인지로, 공개본의 순서와 같다.
export const queriesIn = paragraphs => paragraphs.filter(part => part.position !== null).sort((a, b) => a.position - b.position)
  .map((part, i) => ({n:i + 1, query:dataQuery(part.content), saved_by:part.saved_by})).filter(part => part.query !== null);
// 저장된 결과와 같은지. 순서는 상관없다.
export function sameResults(stored, now) {
  const line = ({n, columns, rows}) => JSON.stringify([n, columns, rows]);
  return JSON.stringify((stored ?? []).map(line).sort()) === JSON.stringify(now.map(line).sort());
}

export function createQueries(client, owner, {url = RUN} = {}) {
  const held = new Set(), allowed = new Set(); // allowed: 이 화면에서 '실행'을 누른 쿼리
  const known = new Map(), wrong = new Map(), running = new Map(); // wrong: 고쳐야 되는 쿼리와 그 까닭
  let writing = false, kept = new WeakMap(); // writing: 글을 쓰는 화면
  const key = sql => sql.replace(/\s+/g, ' ').trim(); // 들여쓰기나 줄바꿈이 달라도 같은 쿼리로 본다
  const isHeld = sql => !allowed.has(key(sql)) && held.has(key(sql));
  async function ask(sql) {
    const {data} = await client.auth.getSession(), token = data?.session?.access_token;
    if (!token) throw Object.assign(new Error('no session'), {code:'auth'});
    const response = await fetch(url, {method:'POST', cache:'no-store', signal:AbortSignal.timeout(30000),
      headers:{Authorization:'Bearer ' + token, 'Content-Type':'application/json'}, body:JSON.stringify({sql})});
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw Object.assign(new Error(result.message ?? 'request ' + response.status), {code:result.error ?? 'query'});
    return result;
  }
  // 새로 실행한다. 같은 쿼리가 도는 중이면 그 답을 같이 기다린다.
  function run(sql) {
    if (isHeld(sql)) return Promise.reject(Object.assign(new Error('held'), {code:'held'}));
    if (!running.has(sql)) running.set(sql, ask(sql).then(result => { known.set(sql, result); return result; },
      error => { if (['sql', 'select', 'many'].includes(error.code)) wrong.set(sql, error); throw error; }).finally(() => running.delete(sql)));
    return running.get(sql);
  }
  return {
    run,
    known:sql => known.get(sql),
    wrong:sql => wrong.get(sql),
    // '실행'을 눌러야 하는지
    waits:sql => writing || isHeld(sql),
    running:sql => running.has(sql),
    // 저절로 실행하지 않게 세워 둔다. 이미 실행한 것은 그 결과가 보인다.
    stop(list) { for (const sql of list) held.add(key(sql)); },
    press(sql) { allowed.add(key(sql)); return run(sql); },
    // 그린 곳마다 데이터 상자들이 마지막으로 보인 결과 [{sql, html}]. 쿼리를 고치는 동안 흐리게 둔다.
    kept(root) { if (!kept.has(root)) kept.set(root, []); return kept.get(root); },
    // 읽을 글을 열 때: 앞서 읽은 값은 버리고, 주인이 저장하지 않은 쿼리를 세워 둔다.
    open(paragraphs) {
      known.clear();
      wrong.clear();
      kept = new WeakMap();
      writing = false;
      this.hold(paragraphs);
    },
    // 쓸 글을 열 때: 이 화면에서 이미 실행한 결과는 그대로 보인다.
    write() { wrong.clear(); kept = new WeakMap(); writing = true; },
    hold(paragraphs) {
      for (const {query, saved_by} of queriesIn(paragraphs)) if (saved_by === owner) held.delete(key(query)); else held.add(key(query));
    },
  };
}
