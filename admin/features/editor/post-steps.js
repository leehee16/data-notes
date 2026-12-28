// 글 관리 안의 세 화면을 주소와 맞춘다. 규칙은 admin/back.js.
//   목록 /admin/?view=editor · 읽기 …&read=글 번호 · 편집 …&edit=글 번호
import { closeStep, openNext, openStep, settled, swapStep, takeSeat, undoBack } from '../../back.js';

const list = '/admin/?view=editor';
const address = step => step ? `${list}&${step.mode}=${step.id}` : list;
const same = (one, other) => one?.mode === other?.mode && one?.id === other?.id;
// 지금 주소가 가리키는 것. 목록이면 null, 글 관리가 아니면 undefined
function here() {
  const params = new URL(location.href).searchParams;
  if (params.get('view') !== 'editor') return undefined;
  const mode = ['read', 'edit'].find(name => params.get(name));
  return mode ? {mode, id:params.get(mode)} : null;
}

// open({mode, id}): 그 글을 연다. 열었으면 true. showList(): 연 글을 치우고 목록을 보인다.
// unsaved(): 쓰던 것이 있는지. leave(mode): 화면의 '목록으로'. 쓰던 것이 있으면 저장하거나 묻는다.
export function postSteps(panel, {open, showList, unsaved, leave}) {
  let shown = null, opening = null, leaving = false;

  // 글을 보이기 바로 전에 부른다. 그 사이에 다른 곳으로 갔으면 false
  function enter(mode, id) {
    const next = {mode, id}, now = here();
    if (now === undefined || opening && !same(opening, now)) return false;
    // 읽던 글에서 글 링크로 간 것이면 보던 글 위에 쌓고, 읽기와 편집 사이는 그 자리에서 바꾼다
    if (!same(now, next)) (!shown ? openStep : shown.mode === 'read' && mode === 'read' && id !== shown.id ? openNext : swapStep)(address(next));
    shown = next;
    return true;
  }
  function back() {
    shown = null;
    showList();
  }
  // 버튼으로 목록에 돌아온다
  async function exit() {
    await settled();
    back();
    if (here()) closeStep(address(null));
  }
  async function openHere() {
    if (opening && same(opening, here())) return;
    const want = opening = here();
    const opened = await open(want);
    if (opening !== want) return;
    opening = null;
    if (opened) { takeSeat(); return; }
    if (!same(here(), want)) return;
    await settled();
    back();
    closeStep(address(null));
  }
  function follow() {
    const now = here();
    if (now === undefined || same(now, shown)) return;
    if (shown && unsaved()) {
      if (!panel.isConnected) return; // 다른 화면에서 돌아오는 중. show가 쓰던 글을 다시 올린다
      undoBack();
      if (leaving) return;
      leaving = true;
      void leave(shown.mode).finally(() => { leaving = false; });
      return;
    }
    // 읽던 글에서 앞의 글로 가면 새 글이 뜰 때까지 지금 글을 둔다
    if (shown && !(shown.mode === 'read' && now?.mode === 'read')) { back(); takeSeat(); }
    if (now) void openHere(); else opening = null;
  }
  window.addEventListener('popstate', follow, {capture:true});

  return {
    enter, exit,
    // 주소가 글이면 그 글부터 연다(새로고침)
    start() { if (!here()) return false; void openHere(); return true; },
    // 메뉴로 다시 오면 보던 글이 그대로 있고, 뒤로 가면 목록이다.
    // 다른 화면이 글 하나를 골라 보냈으면(대시보드) 그 글을 연다. 쓰던 것이 있으면 쓰던 글이 먼저다.
    show() {
      const now = here();
      if (same(now, shown)) return;
      if (now && !(shown && unsaved())) {
        if (shown) back();
        void openHere();
      } else if (shown) openStep(address(shown));
    },
    dispose() { window.removeEventListener('popstate', follow, {capture:true}); },
  };
}
