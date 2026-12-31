// 글 관리 안의 세 화면을 주소와 맞춘다. 규칙은 admin/back.js.
//   목록 /editor/ · 묶음 …?group=묶음 번호 · 읽기 …?read=글 번호 · 편집 …?edit=글 번호
// 묶음 페이지에서 연 글은 그 위에 쌓여서, '목록으로'도 뒤로 가기도 묶음 페이지로 돌아간다.
import { backOne, closeStep, openNext, openStep, settled, swapStep, takeSeat, undoBack } from '../../back.js';

const list = '/editor/';
const address = step => step ? `${list}?${step.mode}=${step.id}` : list;
const same = (one, other) => one?.mode === other?.mode && one?.id === other?.id;
// 지금 주소가 가리키는 것. 목록이면 null, 글 관리가 아니면 undefined
function here() {
  const {pathname, searchParams:params} = new URL(location.href);
  if (pathname !== list) return undefined;
  const mode = ['read', 'edit', 'group'].find(name => params.get(name));
  const comment = params.get('comment');
  return mode ? {mode, id:params.get(mode), ...(/^[a-f0-9-]{36}$/i.test(comment) && {comment})} : null;
}
// 사이드바의 '글'처럼 글 목록 주소(/editor/)를 가리키는 링크인지
function listLink(href) {
  try {
    const url = new URL(href, location.href);
    return url.origin === new URL(location.href).origin && url.pathname + url.search === list;
  } catch { return false; }
}

// open({mode, id}): 그 글을 연다. 열었으면 true. showList(): 연 글을 치우고 목록을 보인다.
// unsaved(): 쓰던 것이 있는지. leave(mode): 화면의 '목록으로'. 쓰던 것이 있으면 저장하거나 묻는다.
export function postSteps(panel, {open, showList, unsaved, leave}) {
  let shown = null, opening = null, leaving = false, fromGroup = false, toList = false;

  // 글을 보이기 바로 전에 부른다. 그 사이에 다른 곳으로 갔으면 false
  function enter(mode, id) {
    const next = {mode, id}, now = here();
    if (now === undefined || opening && !same(opening, now)) return false;
    // 읽던 글에서 글 링크로 간 것이면 보던 글 위에 쌓고, 읽기와 편집 사이는 그 자리에서 바꾼다
    const onGroup = shown?.mode === 'group';
    if (!same(now, next)) (!shown ? openStep : mode === 'read' && (onGroup || shown.mode === 'read' && id !== shown.id) ? openNext : swapStep)(address(next));
    // 읽기와 편집을 오가는 동안에는 그대로 두고, 읽던 글에서 다른 글로 가면 바로 아래는 읽던 글이다
    fromGroup = mode !== 'group' && (onGroup || fromGroup && shown?.id === id);
    shown = next;
    return true;
  }
  function back() {
    shown = null;
    fromGroup = false;
    showList();
  }
  // 버튼으로 목록에 돌아온다
  async function exit() {
    await settled();
    if (fromGroup && !toList && here()) {
      // 한 칸만 돌아가 묶음 페이지를 연다
      fromGroup = false;
      backOne();
      await settled();
      shown = null;
      await openHere();
      return;
    }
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
  // '목록으로'와 같이 묻고 목록으로 돌아간다. 취소하면 그대로 둔다.
  function askLeave() {
    if (leaving) return;
    leaving = true;
    void leave(shown.mode).finally(() => { leaving = false; toList = false; });
  }
  // 사이드바의 '글'을 누르면 쓰던 것을 묻고 목록으로 돌아간다('목록으로' 버튼과 같은 길).
  // 아직 글을 여는 중이었으면 연 것을 치우고 목록 주소로 맞춘다.
  async function home() {
    if (shown) { toList = true; askLeave(); return; } // 묶음에서 연 글이어도 글 목록으로
    if (!here()) return;
    opening = null;
    await settled();
    back();
    if (here()) closeStep(address(null));
  }
  // 사이드바 링크는 작업공간(admin/workspace.js)이 받는다. 그 사이에 이 화면 안에서 쿼리만 바뀐
  // 글 읽기·편집 주소는 작업공간이 같은 화면으로 보고 넘기므로, 목록 링크만 여기서 먼저 받는다.
  function onListLink(event) {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const link = event.target?.closest?.('a[href]');
    if (!link || link.target || link.hasAttribute?.('download')) return;
    if (!here() || !listLink(link.href)) return;
    event.preventDefault();
    void home();
  }
  function follow() {
    const now = here();
    if (now === undefined || same(now, shown)) return;
    if (shown && unsaved()) {
      if (!panel.isConnected) return; // 다른 화면에서 돌아오는 중. show가 쓰던 글을 다시 올린다
      undoBack();
      askLeave();
      return;
    }
    // 읽던 글에서 앞의 글로 가면 새 글이 뜰 때까지 지금 글을 둔다
    // 글과 묶음 페이지 사이를 오갈 때도 새 화면이 뜰 때까지 둔다
    const keep = now && (shown?.mode === 'read' && (now.mode === 'read' || now.mode === 'group') || shown?.mode === 'group' && now.mode === 'read');
    if (shown && !keep) { back(); takeSeat(); }
    if (now) void openHere(); else opening = null;
  }
  window.addEventListener('popstate', follow, {capture:true});
  document.addEventListener('click', onListLink, true);

  return {
    enter, exit,
    // 주소가 글이면 그 글부터 연다(새로고침)
    start() { if (!here()) return false; void openHere(); return true; },
    // 메뉴로 다시 오면 목록에서 시작한다. 쓰던 것이 있으면 보던 글을 그대로 두고, 뒤로 가면 목록이다.
    // 다른 화면이 글 하나를 골라 보냈으면(대시보드) 그 글을 연다. 쓰던 것이 있으면 쓰던 글이 먼저다.
    show() {
      const now = here();
      // 처음 글을 여는 중 떠났으면 shown은 아직 null이어도 목록은 숨겨져 있다.
      if (now === null && !shown) { opening = null; back(); return; }
      if (same(now, shown)) return;
      if (now && !(shown && unsaved())) {
        if (shown) back();
        void openHere();
      } else if (shown && now === null && !unsaved()) back();
      else if (shown) openStep(address(shown));
    },
    dispose() {
      window.removeEventListener('popstate', follow, {capture:true});
      document.removeEventListener('click', onListLink, true);
    },
  };
}
