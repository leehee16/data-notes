const bytes = new TextEncoder();

// Keep a submitted snapshot separate from edits made while its request is pending.
export function bindClipboardComposer({form, field, send, retry, message, insert, onSaved, maxBytes = 32 * 1024}) {
  let inFlight = null;
  let failedDraft = '';
  let disposed = false;
  function sync() {
    send.disabled = disposed || !!inFlight || !!failedDraft || !field.value.trim();
    retry.hidden = !failedDraft;
    retry.disabled = disposed || !!inFlight;
  }
  function report(kind, text) {
    message.dataset.kind = kind;
    message.textContent = text;
  }
  async function save(content, fromRetry = false) {
    if (disposed || inFlight || !content.trim() || (failedDraft && !fromRetry)) return;
    if (bytes.encode(content).length > maxBytes) {
      report('error', '한 번에 32KB까지 저장할 수 있습니다.');
      return;
    }
    if (!fromRetry) field.value = '';
    const controller = new AbortController();
    inFlight = controller;
    sync();
    report('pending', '저장 중');
    let failed = false;
    try { await insert(content, controller.signal); }
    catch { failed = true; }
    finally { inFlight = null; }
    if (disposed) return;
    if (failed) {
      if (!field.value) {
        field.value = content;
        failedDraft = '';
        report('error', '저장하지 못했습니다. Enter로 다시 시도하세요.');
      } else {
        failedDraft = content;
        report('error', '이전 입력을 저장하지 못했습니다. 지금 입력은 그대로 남아 있습니다.');
      }
      sync();
      return;
    }
    if (fromRetry) failedDraft = '';
    report('success', field.value ? '저장했습니다. 남은 입력은 Enter로 저장하세요.' : '저장했습니다.');
    sync();
    onSaved();
  }
  form.addEventListener('submit', event => {
    event.preventDefault();
    void save(field.value);
  });
  retry.addEventListener('click', () => {
    if (failedDraft) void save(failedDraft, true);
  });
  field.addEventListener('input', sync);
  field.addEventListener('paste', event => {
    const pasted = event.clipboardData?.getData('text/plain');
    if (!pasted) return;
    event.preventDefault();
    field.setRangeText(pasted, field.selectionStart, field.selectionEnd, 'end');
    sync();
    if (!inFlight && !failedDraft) form.requestSubmit();
  });
  field.addEventListener('keydown', event => {
    if (!event.isComposing && event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      form.requestSubmit();
    }
  });
  sync();
  return {dispose() { disposed = true; inFlight?.abort(); }};
}
