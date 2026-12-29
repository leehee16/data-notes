// 줄을 보관함·휴지통으로 옮기기. 되살릴 수 있는 일이라 묻지 않고 하고, 5초 동안 되돌리기를 띄운 뒤에 실제로 저장한다.
import { resetSwipe } from '../../design/swipe-row.js';

const undoDelay = 5000;

// list: 줄(li[data-row-id])이 든 요소, isDisposed(): 화면을 떠났는지, refresh(): 목록 다시 읽기
export function createRowMoves({list, writes, notice, isDisposed, refresh}) {
  const pendingTrash = new Set(); // 저장하기 전이지만 목록에서 감춘 항목의 id
  let pendingMove = null, undoTimer;
  const rowOf = id => list.querySelector(`[data-row-id="${CSS.escape(id)}"]`);

  function endUndo() { clearTimeout(undoTimer); notice.endUndo(); }
  // 이미 저장한 일의 되돌리기. run(): 되돌리는 저장
  function offerUndo(text, run) {
    flush();
    endUndo();
    notice.undo(text, () => { endUndo(); void run(); });
    undoTimer = setTimeout(endUndo, undoDelay);
  }

  async function commit(move) {
    clearTimeout(move.timer);
    if (pendingMove === move) { pendingMove = null; notice.endUndo(); }
    try {
      if (move.op === 'archive') {
        const {data, error} = await writes.archive(move.row.id);
        if (error || data !== true) throw error || new Error('Item unavailable');
        move.row.archived = true;
      } else {
        const {data, error} = await writes.trash(move.row.id);
        if (error) throw error;
        if (!data?.length) throw new Error('Item changed');
      }
    } catch {
      if (!isDisposed()) {
        notice.bad(move.op === 'archive' ? '보관하지 못했어요. 다시 눌러 주세요.' : '휴지통으로 옮기지 못했어요. 다시 눌러 주세요.');
      }
    } finally {
      pendingTrash.delete(move.row.id);
      if (!isDisposed()) refresh();
    }
  }
  // 기다리던 옮기기를 바로 저장
  function flush() { if (pendingMove) void commit(pendingMove); }

  // op: 'archive' | 'trash'
  function queue(row, op) {
    flush();
    endUndo();
    if (op === 'archive' && row.archived) {
      notice.info('이미 보관한 항목이에요.');
      return;
    }
    const move = {row, op};
    move.timer = setTimeout(() => void commit(move), undoDelay);
    pendingMove = move;
    if (op === 'trash') {
      pendingTrash.add(row.id);
      rowOf(row.id)?.setAttribute('hidden', '');
    }
    notice.undo(op === 'archive' ? '보관했어요.' : '휴지통으로 옮겼어요.', cancel);
  }
  function cancel() {
    const move = pendingMove;
    if (!move) return;
    clearTimeout(move.timer);
    pendingMove = null;
    pendingTrash.delete(move.row.id);
    const entry = rowOf(move.row.id);
    if (entry) resetSwipe(entry);
    notice.endUndo();
  }
  return {queue, offerUndo, endUndo, flush, isHidden:row => pendingTrash.has(row.id)};
}
