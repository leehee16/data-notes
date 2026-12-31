// 팝업 기록과 목록 필터 기록은 별개다. URL 이동은 back.js만 맡는다.
import { goTo, settled, swapStep } from '../../back.js';
import { listFiltersFrom, listFiltersUrl } from './list-filters.js';

export function createListLocation({state, onRestore, isActive = () => true, popupOpen = () => false}) {
  let disposed = false, version = 0, pending = false;
  const atList = () => location.pathname === '/editor/' && !['read', 'edit', 'group'].some(key => new URLSearchParams(location.search).has(key));
  async function sync(replace = false) {
    if (disposed) return;
    pending = true;
    if (popupOpen()) return;
    const mine = ++version;
    await settled();
    if (disposed || mine !== version || !atList() || !isActive()) return;
    const next = listFiltersUrl(location.href, state());
    pending = false;
    if (next !== location.pathname + location.search + location.hash) (replace ? swapStep : goTo)(next);
  }
  function restore() {
    if (disposed || !atList() || popupOpen()) return;
    version++; pending = false;
    onRestore(listFiltersFrom(location.search));
  }
  window.addEventListener('popstate', restore);
  return {sync, restore, afterPopup:() => { if (pending) void sync(); }, dispose() {
    disposed = true; version++; window.removeEventListener('popstate', restore);
  }};
}
