const table = 'clipboard_item_memos';
const maxBytes = 8192;
const encoder = new TextEncoder();
const make = (tag, text) => {
  const el = document.createElement(tag);
  if (text) el.textContent = text;
  return el;
};

export function createClipboardMemo(client, owner) {
  const element = make('section');
  element.className = 'clipboard-note-panel';
  const heading = make('h3', '내 메모');
  heading.id = 'clipboard-memo-heading';
  element.setAttribute('aria-labelledby', heading.id);
  const form = make('form');
  const input = make('textarea');
  input.className = 'control clipboard-memo-input';
  input.rows = 3;
  input.placeholder = '이 항목을 기억할 메모';
  input.setAttribute('aria-label', '내 메모');
  const save = make('button', '메모 저장');
  save.type = 'submit';
  save.className = 'button';
  const status = make('p');
  status.className = 'clipboard-memo-status';
  status.setAttribute('role', 'status');
  form.append(input, save, status);
  element.append(heading, form);

  let current, snapshot, busy, ready, readOnly;
  const sync = () => {
    input.disabled = !ready || busy;
    input.readOnly = readOnly;
    save.hidden = readOnly;
    save.disabled = !ready || busy || readOnly || input.value === (snapshot?.memo ?? '');
  };
  function close() {
    current?.abort();
    current = snapshot = null;
    ready = busy = readOnly = false;
    input.value = '';
    status.textContent = '';
    sync();
  }
  async function open(sourceId, trashed = false) {
    close();
    if (!sourceId) return;
    const req = current = new AbortController();
    req.sourceId = sourceId;
    readOnly = trashed;
    sync();
    status.textContent = '메모를 불러오는 중입니다.';
    const timeout = setTimeout(() => req.abort(), 10000);
    try {
      const {data, error} = await client.from(table).select('memo,revision')
        .eq('user_id', owner).eq('clipboard_item_id', sourceId).maybeSingle().abortSignal(req.signal);
      if (current !== req) return;
      if (error) {
        status.textContent = ['PGRST205','42P01'].includes(error.code)
          ? '메모 저장은 DB 반영 후 사용할 수 있습니다.' : '메모를 불러오지 못했습니다.';
        return;
      }
      snapshot = data ?? null;
      input.value = snapshot?.memo ?? '';
      status.textContent = trashed && !input.value ? '저장한 메모가 없습니다.' : '';
      ready = true;
      sync();
    } catch {
      if (current === req) status.textContent = '메모를 불러오지 못했습니다.';
    } finally { clearTimeout(timeout); }
  }
  input.addEventListener('input', sync);
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (save.disabled || !current) return;
    const value = input.value.trim() ? input.value : '';
    if (encoder.encode(value).length > maxBytes) {
      status.textContent = '메모는 UTF-8 기준 8KB까지 저장할 수 있습니다.';
      return;
    }
    const original = current;
    const req = new AbortController();
    original.signal.addEventListener('abort', () => req.abort(), {once:true,signal:req.signal});
    const timeout = setTimeout(() => req.abort(), 10000);
    busy = true;
    sync();
    status.textContent = '저장 중입니다.';
    try {
      const tableQuery = client.from(table);
      const query = snapshot ? tableQuery.update({memo:value})
        .eq('user_id', owner).eq('clipboard_item_id', original.sourceId).eq('revision', snapshot.revision)
        : tableQuery.insert({clipboard_item_id:original.sourceId,memo:value});
      const {data,error} = await query.select('memo,revision').maybeSingle().abortSignal(req.signal);
      if (current !== original) return;
      if (error?.code === '23505' || (!error && !data)) {
        status.textContent = '다른 기기에서 메모가 바뀌었습니다. 작성 내용을 복사해 둔 뒤 창을 다시 열어 주세요.';
        ready = false;
        input.readOnly = true;
        return;
      }
      if (error) throw error;
      snapshot = data;
      input.value = data.memo;
      status.textContent = '메모를 저장했습니다.';
    } catch {
      if (current === original) status.textContent = '메모 저장을 확인하지 못했습니다. 다시 시도해 주세요.';
    } finally {
      clearTimeout(timeout);
      req.abort();
      if (current === original) {
        busy = false;
        sync();
        if (!ready) { input.disabled = false; input.readOnly = true; }
      }
    }
  });
  close();
  return {element, open, close};
}
