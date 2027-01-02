// 상세 창: 읽기 상태로 열려 복사·보관·휴지통. '편집'을 눌러야 제목·분류·내용을 고친다. 휴지통·보관본은 읽기만.
import { isImage, takeFile } from '../../shared/files/clipboard-files.js';
import { categoryOf, uncategorized } from './clipboard-data.js';
import { tooLong } from './clipboard-writes.js';
import { whereOf } from '../../shared/browser-details.js';
import { time } from './clipboard-time.js';
import { button, el, field as labelled, iconButton, pick } from '../../design/ui.js';
import { popup } from '../../design/popup.js';

// moves: 휴지통으로 옮기기와 되돌리기(row-moves.js), getView(): 지금 보기, getCategories(): 지금 분류
export function createItemDetail({writes, moves, notice, getView, getCategories, refresh, isDisposed}) {
  let openRow = null, before = '', editing = false;
  const titleInput = el('input', null, 'control');
  titleInput.maxLength = 60;
  const category = el('div');
  let categoryPick = pick([]);
  const content = el('textarea', null, 'control clipboard-edit-input');
  content.rows = 8;
  const meta = el('p', null, 'ui-label');
  const picture = el('img', null, 'clipboard-detail-image');
  picture.alt = '';
  const contentField = labelled('내용', content);
  const editable = () => openRow && getView() === 'all' && !openRow.deleted_at;
  const snapshot = () => JSON.stringify([titleInput.value, categoryPick.value, content.value]);
  const box = popup({title:'클립보드 항목', wide:true, changed:() => editing && snapshot() !== before, onSubmit:save, onClose() {
    openRow = null;
    editing = false;
    picture.removeAttribute('src');
    titleInput.value = content.value = '';
    box.foot.replaceChildren();
    notice.clear('bad');
  }});
  const head = el('div', null, 'clipboard-detail-head');
  head.append(labelled('제목', titleInput), category);
  box.body.append(picture, head, contentField, meta);

  async function run(query, done, failed, undo) {
    box.setBusy(true);
    notice.busy('저장 중…');
    try {
      const {data, error} = await query(AbortSignal.timeout(10000));
      if (isDisposed()) return;
      if (error) throw error;
      if (data === false || (Array.isArray(data) && !data.length)) {
        notice.bad('다른 기기에서 이 항목이 바뀌었어요. 창을 닫고 다시 열어 주세요.');
        refresh();
        return;
      }
      box.close();
      if (undo) { notice.clear(); moves.offerUndo(done, () => run(undo, '되살렸어요.', '되살리지 못했어요. 다시 눌러 주세요.')); }
      else notice.ok(done);
      refresh();
    } catch {
      if (!isDisposed()) { notice.bad(failed); refresh(); }
    } finally {
      box.setBusy(false);
    }
  }
  function fileButton(row, label, save, main = false) {
    return button(label, {primary:main, className:main && 'clipboard-copy-main', onClick:async () => {
      try { notice.ok(await takeFile(row, {save})); }
      catch { notice.bad(save ? '파일을 받지 못했어요.' : '복사하지 못했어요. 받기를 눌러 주세요.'); }
    }});
  }
  function copyButton(main) {
    return button('복사', {primary:main, className:main && 'clipboard-copy-main', onClick:async () => {
      try {
        await navigator.clipboard.writeText(content.value);
        notice.ok('내용을 복사했어요.');
      } catch { notice.bad('복사하지 못했어요. 브라우저의 클립보드 권한을 확인해 주세요.'); }
    }});
  }
  // 읽기 버튼 줄: 휴지통(왼쪽 끝) · 보관 · 편집 · 복사(오른쪽 끝). 편집 중에는 취소 · 저장.
  function showActions(row) {
    const toTrash = onClick => iconButton('휴지통으로', 'trash', {className:'button button-icon ui-popup-start', onClick});
    const back = onClick => button('되살리기', {primary:true, onClick});
    // main: 복사(파일은 받기)를 가장 큰 버튼으로. 되살리기가 주 버튼인 휴지통에서는 쓰지 않는다.
    const copies = main => !row.file_path ? [copyButton(main)]
      : isImage(row) ? [fileButton(row, '받기', true), fileButton(row, '복사', false, main)] : [fileButton(row, '받기', true, main)];
    const failed = '되살리지 못했어요. 다시 눌러 주세요.', stuck = '휴지통으로 옮기지 못했어요. 다시 눌러 주세요.';
    if (editing) {
      box.foot.replaceChildren(button('취소', {onClick:() => void stopEditing()}), button('저장', {primary:true, submit:true}));
    } else if (getView() === 'archive') {
      box.foot.replaceChildren(toTrash(() => void run(signal => writes.setArchiveTrashed(row.id, true, signal), '보관본을 휴지통으로 옮겼어요.', stuck, signal => writes.setArchiveTrashed(row.id, false, signal))), ...copies(true));
    } else if (getView() === 'archive-trash') {
      box.foot.replaceChildren(...copies(false), back(() => void run(signal => writes.setArchiveTrashed(row.id, false, signal), '보관함으로 되살렸어요.', failed)));
    } else if (row.deleted_at) {
      box.foot.replaceChildren(...copies(false), back(() => void run(signal => writes.restore(row.id, signal), '되살렸어요.', failed)));
    } else {
      // 밀어서 옮길 때와 같은 길로 보낸다(5초 되돌리기, 그 뒤 저장).
      const trash = toTrash(() => { box.close(); moves.queue(row, 'trash'); });
      const keep = button(row.archived ? '보관됨' : '보관', {onClick:() => void run(
        signal => writes.archive(row.id, signal), '보관했어요.', '보관하지 못했어요. 다시 눌러 주세요.')});
      keep.disabled = Boolean(row.archived);
      const change = button('편집', {onClick() { setEditing(true); content.focus(); }});
      box.foot.replaceChildren(trash, keep, change, ...copies(true));
    }
  }
  // 저장된 값으로 칸을 채운다
  function fill(row) {
    const categories = getCategories();
    categoryPick = pick([['', uncategorized], ...categories.map(item => [item.key, item.name])], {value:categoryOf(row, categories)?.key ?? ''});
    category.replaceChildren(labelled('분류', categoryPick));
    titleInput.value = row.insight?.title ?? '';
    content.value = row.content;
    before = snapshot();
  }
  function setEditing(on) {
    editing = on;
    titleInput.readOnly = content.readOnly = !on;
    categoryPick.disabled = !on;
    showActions(openRow);
  }
  // 편집 취소: 고친 것이 있으면 한 번 묻고 읽기 상태로 돌아간다
  async function stopEditing() {
    const row = openRow;
    if (snapshot() !== before && !await box.ask('고친 내용을 버릴까요?', '버리기')) return;
    if (openRow !== row) return;
    fill(row);
    setEditing(false);
  }
  function save() {
    const row = openRow;
    if (!editing || !editable()) return;
    const value = content.value;
    if (!value.trim()) { notice.bad('내용이 비어 있어요.'); return; }
    if (tooLong(value)) { notice.bad('한 번에 32KB까지 저장할 수 있어요.'); return; }
    // 원문을 건드리지 않았으면 줄바꿈까지 저장된 그대로 보냄 (textarea는 CRLF를 LF로 바꿈)
    const kept = value === row.content.replace(/\r\n?/g, '\n') ? row.content : value;
    void run(signal => writes.save(row, {title:titleInput.value.trim(), category:categoryPick.value || null, content:kept}, signal), '저장했어요.', '저장하지 못했어요. 다시 눌러 주세요.');
  }
  return {
    element: box.element,
    close: box.close,
    open(row) {
      openRow = row;
      fill(row);
      // 파일 항목의 원문은 파일 이름이다.
      contentField.firstElementChild.textContent = row.file_path ? '파일 이름' : '내용';
      content.rows = row.file_path ? 2 : 8;
      picture.hidden = !(row.url && isImage(row));
      if (!picture.hidden) picture.src = row.url;
      meta.textContent = [time.format(new Date(row.created_at)), whereOf(row)].filter(Boolean).join(' · ');
      setEditing(false);
      box.open();
    },
  };
}
