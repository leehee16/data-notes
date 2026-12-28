// 저절로 저장하는 때를 정한다. 화면 없이 Node 테스트로 확인한다.
// 손을 멈추고 pause 뒤에, 계속 쓰면 처음 고친 때부터 limit마다 run을 부른다. run은 한 번에 하나만 돌고, 도는 동안 고친 것은 끝난 뒤에 다시 부른다.
export const pauseMs = 2000, limitMs = 20000;

export function autosave(run, {pause = pauseMs, limit = limitMs} = {}) {
  let timer, since = 0, running = null;
  function changed() {
    since ||= Date.now();
    clearTimeout(timer);
    if (!running) timer = setTimeout(now, Math.max(0, Math.min(pause, since + limit - Date.now())));
  }
  // 기다리지 않고 지금 저장한다. 이미 저장하고 있으면 그것이 끝날 때까지 기다린다.
  function now() {
    clearTimeout(timer);
    if (running) return running;
    since = 0;
    running = Promise.resolve().then(run).finally(() => { running = null; if (since) changed(); });
    return running;
  }
  return {changed, now, stop() { clearTimeout(timer); since = 0; }};
}
