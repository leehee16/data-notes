// 적기의 차례와 되돌리기. 누른 것을 하나씩 차례대로 보내고, 실패하면 되돌릴 것을 비우고 다시 읽는다.
import {reason} from '../../shared/purchase/purchases-api.js';

// call: 창구. stop: 화면을 닫았는지(AbortSignal). onState(창구의 답, 마지막인지): 저장된 뒤. onSettled(): 하나가 끝날 때마다(실패해도)
// reread(): 실패한 뒤 다시 읽어 화면에 옮기기. onUndone(): 창구에 적은 것을 되돌린 뒤
export function saveQueue({call, notice, stop, onState, onSettled, reread, onUndone}) {
  let saving = Promise.resolve(), waiting = 0;
  const past = []; // 되돌릴 것. {text, changes: 적은 앞뒤의 줄들(Promise), back: 창구가 아닌 곳에 적은 것을 되돌리기}
  function send(work) {
    waiting++;
    const done = saving.then(work).finally(onSettled);
    saving = done.then(state => {
      waiting--;
      onState(state, !waiting);
    }, async error => {
      waiting--;
      if (stop.aborted) return;
      past.length = 0;
      notice.endUndo();
      try { await reread(); } catch { /* 아래 안내가 다시 누르라고 알린다 */ }
      notice.bad(reason(error, '저장하지 못했어요. 다시 눌러 주세요.'));
    });
    return done;
  }
  function record(text, steps) {
    const changes = [];
    const done = send(async () => {
      let state, result;
      for (const step of steps) {
        result = await call(...await step(state, result));
        changes.unshift(result.change);
        state = result.state;
      }
      return state;
    }).then(() => changes);
    done.catch(() => {});
    remember({text, changes:done});
    return done;
  }
  function remember(entry) {
    past.push(entry);
    if (past.length > 50) past.shift();
    offerUndo();
  }
  const save = (text, answers) => record(text, [() => ['save', {answers}]]);
  function offerUndo() {
    const last = past.at(-1);
    if (!last) { notice.endUndo(); return; }
    notice.undo(last.text, async () => {
      if (past.at(-1) !== last) return;
      past.pop();
      offerUndo();
      if (last.back) { last.back(); return; }
      let changes;
      try { changes = await last.changes; } catch { return; } // 저장이 안 된 것은 이미 알렸다
      send(async () => {
        let state;
        for (const change of changes) ({state} = await call('undo', {change}));
        return state;
      }).then(onUndone, () => {});
    });
  }
  // saving: 마지막으로 보낸 것이 끝나는 약속. waiting: 아직 답이 안 온 수
  return {send, record, remember, save, get saving() { return saving; }, get waiting() { return waiting; }};
}
