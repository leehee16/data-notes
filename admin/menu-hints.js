// 사이드바 메뉴에 붙는 알림 점(대시보드 수신함의 미읽음 등). 메뉴 항목(view) 이름으로 붙여 둔다.
// 화면을 연 동안에만 바뀌는 게 아니라, 화면을 연 뒤 읽음으로 바꾸거나 화면을 열지 않은 채 읽어 온 알림도 반영한다.
// Node에서 시험한다.
export function createMenuHints(linkOf, labelOf) {
  const versions = new Map();
  function write(view, hint) {
    const entry = linkOf(view);
    if (!entry) return;
    entry.toggleAttribute('data-unread', Boolean(hint));
    if (hint) entry.setAttribute('aria-label', labelOf(view) + ', ' + hint);
    else entry.removeAttribute('aria-label');
  }
  return {
    set(view, hint) {
      versions.set(view, (versions.get(view) ?? 0) + 1);
      write(view, hint);
    },
    version(view) { return versions.get(view) ?? 0; },
    // 읽는 동안 그 메뉴의 알림이 바뀌었으면 늦게 온 답은 버린다
    apply(view, version, hint) {
      if (this.version(view) !== version) return false;
      this.set(view, hint);
      return true;
    },
    clear() { versions.clear(); },
  };
}
