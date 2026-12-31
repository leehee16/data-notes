// 새 항목 저장: 입력칸, 저장 버튼, 붙여넣기 버튼, 이미지·파일 끌어 놓기.
import { maxFileSize, pastedFiles, uploadFile } from '../../shared/files/clipboard-files.js';
import { browserDetails } from '../../shared/browser-details.js';
import { tooLong } from './clipboard-writes.js';
import { createPasteButton } from './paste-button.js';
import { button, el, icon, icons } from '../../design/ui.js';
import { tip } from '../../design/tip.js';

// dropTarget: 파일을 끌어 놓을 수 있는 요소, withPaste: 붙여넣기 버튼도 만들지(대시보드 칸에는 없다)
// onSaved(): 저장된 직후. 목록을 다시 읽기 전, refresh(): 목록 다시 읽기, isDisposed(): 화면을 떠났는지
export function createClipboardInput({client, owner, writes, notice, dropTarget, withPaste, onSaved, refresh, isDisposed}) {
  const form = el('form', null, 'clipboard-form');
  form.setAttribute('aria-label', '클립보드 입력');
  const field = el('textarea', null, 'control clipboard-input');
  field.rows = 1;
  field.placeholder = '붙여넣어 바로 저장';
  field.setAttribute('aria-label', '저장할 텍스트 또는 링크');
  const send = button(null, {submit:true, className:'clipboard-send'});
  send.disabled = true;
  send.setAttribute('aria-label', '저장');
  send.append(icon('M12 19V5m-6 6 6-6 6 6', 'clipboard-send-arrow'));
  if (withPaste) send.append(icon('check', 'clipboard-send-check'));
  tip(send, '저장');
  form.append(field, send);

  let writing = false, write, savedTimer;
  function syncSend() { send.disabled = writing || !field.value.trim(); }
  // 저장되면 화살표가 잠깐 초록 체크가 된다.
  const showSaved = on => {
    clearTimeout(savedTimer);
    send.toggleAttribute('data-saved', on);
    if (on) savedTimer = setTimeout(() => send.removeAttribute('data-saved'), 1500);
  };
  // 붙여넣으면 바로 저장한다. 그 저장은 붙여넣기 버튼에 체크를 띄운다(직접 쓰고 Enter면 화살표 자리).
  let pasted = false;
  const savePasted = () => {
    pasted = true;
    syncSend();
    if (!writing) form.requestSubmit();
  };
  const paste = withPaste ? createPasteButton({form, field, onPasted:savePasted, onFiles:files => void saveFiles(files), check:icons.check, onFail:text => {
    notice.bad(text);
  }}) : null;

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const viaPaste = pasted;
    pasted = false;
    if (isDisposed() || writing) return;
    const content = field.value;
    if (!content.trim()) return;
    if (tooLong(content)) {
      notice.bad('한 번에 32KB까지 저장할 수 있어요.'); return;
    }
    writing = true;
    send.disabled = true;
    notice.busy('저장 중…');
    write = new AbortController();
    try {
      const {error} = await writes.addText(content, write.signal);
      if (error) throw error;
      if (!isDisposed()) {
        // 저장하는 동안 이어 붙인 글이 있으면 보낸 부분만 지우고 새로 넣은 글만 남긴다.
        if (field.value === content) field.value = '';
        else if (field.value.startsWith(content)) field.value = field.value.slice(content.length).replace(/^\n+/, '');
        notice.ok(field.value ? '저장했어요. 남은 글은 Enter로 저장해 주세요.' : '저장했어요.');
        onSaved();
        if (viaPaste && paste) paste.showSaved();
        else showSaved(true);
        refresh();
      }
    } catch {
      if (!isDisposed()) {
        notice.bad('저장하지 못했어요. Enter로 다시 저장해 주세요.');
      }
    } finally {
      writing = false;
      syncSend();
    }
  });
  // 붙여넣거나 끌어 놓은 이미지·파일은 바로 저장한다.
  async function saveFiles(files) {
    if (isDisposed() || writing || !files.length) return;
    if (files.some(file => !file.size || file.size > maxFileSize)) {
      notice.bad('파일은 하나에 50MB까지예요. 빈 파일은 저장할 수 없어요.'); return;
    }
    writing = true;
    send.disabled = true;
    notice.busy('저장 중…');
    write = new AbortController();
    try {
      for (const file of files) await uploadFile(client, owner, file, browserDetails(), write.signal);
      if (!isDisposed()) {
        notice.ok('저장했어요.');
        onSaved();
        if (paste) paste.showSaved();
        else showSaved(true);
      }
    } catch {
      if (!isDisposed()) notice.bad('파일을 저장하지 못했어요. 다시 넣어 주세요.');
    } finally {
      writing = false;
      syncSend();
      if (!isDisposed()) refresh();
    }
  }
  const hasFiles = event => [...(event.dataTransfer?.types ?? [])].includes('Files');
  dropTarget.addEventListener('dragover', event => { if (hasFiles(event)) event.preventDefault(); });
  dropTarget.addEventListener('drop', event => {
    if (!hasFiles(event)) return;
    event.preventDefault();
    void saveFiles([...event.dataTransfer.files]);
  });
  field.addEventListener('input', () => {
    syncSend();
    showSaved(false);
    // 새 글이 들어오면 앞의 '저장했어요'는 지운다(아직 저장 전인 글로 오해하지 않게).
    notice.clear('ok');
  });
  field.addEventListener('paste', event => {
    const files = pastedFiles(event.clipboardData);
    if (files.length) {
      event.preventDefault();
      void saveFiles(files);
      return;
    }
    const text = event.clipboardData?.getData('text/plain');
    if (!text) return;
    event.preventDefault();
    field.setRangeText(text, field.selectionStart, field.selectionEnd, 'end');
    savePasted();
  });
  field.addEventListener('keydown', event => {
    if (!event.isComposing && event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      form.requestSubmit();
    }
  });

  return {form, pasteButton:paste?.element ?? null, dispose() {
    paste?.dispose();
    clearTimeout(savedTimer);
    write?.abort();
  }};
}
