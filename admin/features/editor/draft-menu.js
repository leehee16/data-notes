// 글 하나의 ⋯: 읽기 말고 할 일은 모두 이 팝업에 있다.
import { button, icon } from '../../design/ui.js';
import { popup } from '../../design/popup.js';
import { shapes } from './draft-tiles.js';

// isBusy(): 저장하는 중인지. 나머지는 고른 일을 하는 함수. open은 편집을 연다(글, 누른 버튼)
export function mountDraftMenu({rights, isBusy, open, openPublic, editMeta, chooseGroup, setTrashed}) {
  const menu = popup();
  menu.body.classList.add('draft-menu');
  function openMenu(row, more) {
    if (isBusy()) return;
    const item = (text, shape, run) => {
      const choice = button('', {onClick:() => { menu.close(); run(); }});
      choice.append(icon(shape), text);
      return choice;
    };
    menu.heading.textContent = row.title;
    const mine = rights.edits(row.writer), all = rights.manage;
    menu.body.replaceChildren(...[
      mine && item('편집', shapes.edit, () => void open(row, more)),
      all && item('공개', shapes.show, () => openPublic(row)),
      mine && item('카테고리·태그', shapes.tag, () => editMeta(row)),
      all && item('묶음', shapes.group, () => chooseGroup(row)),
      all && item('휴지통으로', 'trash', () => void setTrashed(row, true))].filter(Boolean));
    menu.open();
  }
  return {element:menu.element, openMenu, close:menu.close};
}
