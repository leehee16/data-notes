// 글 관리: 작업공간을 떠나기 전까지 화면을 그대로 두고(쓰던 글 유지), 다시 열면 목록만 새로 읽는다.
export function mountEditor({client, owner, label}) {
  const element = document.createElement('section');
  element.className = 'workspace-draft';
  element.dataset.editorView = 'editor';
  const heading = document.createElement('h1');
  heading.className = 'quota-sr-only';
  heading.textContent = label;
  element.append(heading, document.querySelector('#draft-panel-template').content.cloneNode(true));
  let controller = null, listDirty = true, disposed = false;
  const view = {element, broken:false};
  const refresh = () => {
    listDirty = false;
    void controller.refresh().then(ok => { if (!ok) listDirty = true; });
  };
  import('./draft-editor.js').then(({mountDraftEditor}) => {
    if (disposed) return;
    controller = mountDraftEditor(element, client, owner, 'editor', () => { listDirty = true; });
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
