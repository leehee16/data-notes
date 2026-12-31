// 글 관리: 작업공간을 떠나기 전까지 화면을 그대로 두고(쓰던 글 유지), 다시 열면 목록만 새로 읽는다.
import { page, pageHead } from '../../design/ui.js';
import { createNotice } from '../../design/notice.js';
import { editorRights } from './rights.js';

export function mountEditor({client, owner, isOwner, access, label, hrefOf}) {
  const element = page({className:'workspace-draft'});
  element.dataset.editorView = 'editor';
  let controller = null, listDirty = true, disposed = false;
  const refresh = () => {
    listDirty = false;
    void controller.refresh().then(ok => { if (!ok) listDirty = true; });
  };
  // 제목 줄: 글 관리 + 새 글(+) + 목록 새로고침. 새 글·새로고침은 목록을 볼 때만 보인다(draft-manager가 채운다).
  const head = pageHead(label, {refreshLabel:'글 목록 새로고침', onRefresh:() => { if (controller) refresh(); }});
  element.append(head.element, document.querySelector('#draft-panel-template').content.cloneNode(true));
  // 쓰는 칸도 다른 화면과 같은 틀(ui-card, 화면을 통째로 담으니 카드 모양 없이). 템플릿은 /admin과 같이 쓰므로 여기서만 바꾼다.
  element.querySelector('#editor')?.classList.replace('surface', 'ui-card');
  element.querySelector('#editor')?.classList.add('ui-card-flat');
  const view = {element, broken:false};
  Promise.all([import('./draft-editor.js'), editorRights(client, access)]).then(([{mountDraftEditor}, rights]) => {
    if (disposed) return;
    controller = mountDraftEditor(element, client, owner, 'editor', () => { listDirty = true; }, head, rights, {worklogHref:hrefOf?.('worklog') ?? null, canClip:Boolean(isOwner)});
    refresh();
  }).catch(() => {
    if (disposed) return;
    createNotice(element).bad('편집기를 열지 못했어요. 메뉴를 다시 눌러 주세요.');
    view.broken = true;
  });
  view.show = () => { controller?.show(); if (listDirty && controller) refresh(); };
  view.leave = () => controller?.leave();
  view.dispose = () => { disposed = true; controller?.dispose(); };
  return view;
}
