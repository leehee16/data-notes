// 글 하나의 '카테고리·태그 고치기' 팝업
import { button, el, field } from '../../design/ui.js';
import { popup } from '../../design/popup.js';
import { validTags, tagLimitMessage } from '../../shared/taxonomy/draft-taxonomy.js';

// isBusy(): 다른 것을 저장하는 중인지. update: draft-manager.js의 저장. onSaved(글): 저장하고 창이 닫힌 뒤
export function mountDraftMeta({notice, categories, isBusy, update, onSaved}) {
  const categoryPick = categories.categoryPick();
  const topicsInput = el('input',null,'control');
  topicsInput.maxLength = 600;
  topicsInput.placeholder = '예: 서피스, Ubuntu, Docker';
  const tagField = categories.tagField(topicsInput);
  const context = el('p',null,'draft-meta-context');
  let selected = null, before = '';
  const snapshot = () => JSON.stringify([categoryPick.value, topicsInput.value]);
  const box = popup({title:'카테고리·태그 고치기', changed:() => snapshot() !== before, onSubmit:() => void saveMeta(), onClose:() => notice.clear('bad')});
  box.body.append(context,field('카테고리',categoryPick.control),field('태그 (쉼표로 구분, 10개까지)',topicsInput));
  box.foot.append(button('취소',{onClick:box.requestClose}),button('저장',{primary:true, submit:true}));

  function editMeta(row) {
    if (isBusy()) return;
    selected = row;
    context.textContent = row.title;
    categoryPick.value = row.category_id;
    tagField.value = row.topics;
    before = snapshot();
    box.open(categoryPick.control);
  }
  async function saveMeta() {
    const topics = tagField.value;
    if (!validTags(topics)) { notice.bad(tagLimitMessage); return; }
    const row = selected;
    const category_id = categoryPick.value;
    if (category_id === row.category_id && JSON.stringify(topics) === JSON.stringify(row.topics)) { box.close(); return; }
    box.setBusy(true);
    const saved = await update(row,{category_id,topics},'저장했어요.');
    box.setBusy(false);
    if (saved && box.isOpen) {
      box.close();
      onSaved(row);
    }
  }
  return {element:box.element, editMeta, close:box.close};
}
