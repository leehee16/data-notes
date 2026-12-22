// 글 관리: 작업공간을 떠나기 전까지 화면을 그대로 두고(쓰던 글 유지), 다시 열면 목록만 새로 읽는다.
import { page, pageHead } from '../../design/ui.js';

export function mountEditor({client, owner, label}) {
  const element = page({className:'workspace-draft', width:'wide'});
  element.dataset.editorView = 'editor';
  let controller = null, listDirty = true, disposed = false;
  const refresh = () => {
    listDirty = false;
    void controller.refresh().then(ok => { if (!ok) listDirty = true; });
  };
  // 제목 줄: 글 관리 + 새 글(+) + 목록 새로고침. 새 글·새로고침은 목록을 볼 때만 보인다(draft-manager가 채운다).
  const head = pageHead(label, {refreshLabel:'글 목록 새로고침', onRefresh:() => { if (controller) refresh(); }});
  element.append(head.element, document.querySelector('#draft-panel-template').content.cloneNode(true));
  const view = {element, broken:false};
  import('./draft-editor.js').then(({mountDraftEditor}) => {
    if (disposed) return;
    controller = mountDraftEditor(element, client, owner, 'editor', () => { listDirty = true; }, head);
    refresh();
  }).catch(() => {
    if (disposed) return;
    element.querySelector('#draft-status').textContent = '편집기를 열지 못했습니다. 메뉴를 다시 열어 주세요.';
    view.broken = true;
  });
  view.show = () => { if (listDirty && controller) refresh(); };
  view.leave = () => controller?.leave();
  view.dispose = () => { disposed = true; controller?.dispose(); };
  return view;
}
