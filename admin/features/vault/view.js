// 보관함(팝업): 개인 비밀번호·토큰·비밀값을 브라우저에서 암호화해 secret 스키마에 보관한다.
// 화면 상태는 셋: 최초 설정(setup) · 잠김(locked) · 열림(open). 15분이 지나면 세션이 잠근다.
// 팝업을 닫아도 열어 둔 세션은 남고, 대시보드 카드와는 admin/shared/vault/session.js 구독으로 맞춘다.
import { button, el, iconButton, searchBox } from '../../design/ui.js';
import { createNotice } from '../../design/notice.js';
import {
  decryptJson, deriveKekFromPassword, encryptJson, fromBytea, generateDek, generateSalt,
  KDF_DEFAULTS, unwrapDek, wrapDek,
} from '../../shared/vault/crypto.js';
import { copySecret, getDek, isUnlocked, lock, subscribe, unlock } from '../../shared/vault/session.js';
import {
  createVaultEntry, createVaultMeta, deleteVaultEntry, listVaultEntries, readVaultMeta, updateVaultEntry,
} from '../../shared/vault/vault-api.js';

export { vaultWidgets } from './card.js';

const KIND_LABEL = { login: '로그인', token: '토큰', secret: '비밀값' };
const EYE = 'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z';
const EYE_OFF = 'M3 3l18 18 M10.6 10.6a2 2 0 0 0 2.8 2.8 M9.9 5.2A10.6 10.6 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-3.2 4.1 M6.6 6.6C3.7 8.6 2 12 2 12s3.5 7 10 7a9.7 9.7 0 0 0 4.1-.9';
const MIN_PASSWORD = 8;

function sortEntries(rows) {
  return [...rows].sort((a, b) => String(b.updated_at ?? '').localeCompare(String(a.updated_at ?? '')));
}

function searchable(entry) {
  return [entry.overview?.title, entry.overview?.site, entry.overview?.username]
    .filter(Boolean).join(' ').toLowerCase();
}

export function mountVault({ client, owner, isOwner = false }) {
  const element = el('div', null, 'vault-page');
  if (!isOwner) {
    element.hidden = true;
    return { element, dispose() {} };
  }
  const notice = createNotice(element);
  const screen = el('div', null, 'vault-screen');
  element.append(screen);

  let meta = null;
  let entries = [];
  let state = 'loading';
  let busy = false;
  let starting = false;
  let disposed = false;
  let version = 0;
  let query = '';
  let revealed = new Set();
  let form = null; // {id: string|null, dirty: boolean}
  let armed = null; // 삭제 두 번째 누름을 기다리는 항목 id

  function showLoading() {
    state = 'loading';
    screen.replaceChildren(el('p', '불러오는 중…', 'ui-status vault-status'));
  }

  function showLoadError() {
    state = 'error';
    const box = el('div', null, 'vault-panel');
    box.append(
      el('p', '보관함을 불러오지 못했어요.', 'ui-status vault-status'),
      button('다시 시도', { small: true, onClick: () => void init() }),
    );
    screen.replaceChildren(box);
  }

  async function loadEntries(dek, token = version) {
    const { data, error } = await listVaultEntries(client);
    if (disposed || token !== version) return false;
    if (error) {
      entries = [];
      notice.bad('보관함 항목을 불러오지 못했어요.');
      return false;
    }
    const rows = [];
    let failed = 0;
    for (const row of data ?? []) {
      try {
        const overview = await decryptJson(row.overview_ct, row.overview_iv, dek);
        const detail = await decryptJson(row.detail_ct, row.detail_iv, dek);
        rows.push({ id: row.id, kind: row.kind, overview, detail, updated_at: row.updated_at });
      } catch {
        failed += 1;
      }
    }
    if (disposed || token !== version) return false;
    entries = sortEntries(rows);
    if (failed) notice.bad(`항목 ${failed}개를 풀지 못했어요.`);
    return true;
  }

  async function openWithSession() {
    const dek = getDek();
    if (!dek) { showLocked(); return; }
    const token = ++version;
    const ok = await loadEntries(dek, token);
    if (disposed || token !== version || !isUnlocked()) return;
    if (!ok) { showLoadError(); return; }
    drawOpen();
  }

  function showSetup() {
    state = 'setup';
    const box = el('form', null, 'vault-panel vault-setup');
    box.setAttribute('aria-label', '마스터 비밀번호 설정');
    const pw = el('input', null, 'control vault-field');
    pw.type = 'password';
    pw.autocomplete = 'new-password';
    pw.placeholder = `마스터 비밀번호 (${MIN_PASSWORD}자 이상)`;
    pw.setAttribute('aria-label', '마스터 비밀번호');
    const again = el('input', null, 'control vault-field');
    again.type = 'password';
    again.autocomplete = 'new-password';
    again.placeholder = '마스터 비밀번호 확인';
    again.setAttribute('aria-label', '마스터 비밀번호 확인');
    const submit = button('보관함 만들기', { primary: true, submit: true });
    box.append(
      el('h2', '마스터 비밀번호를 정해 주세요', 'vault-heading'),
      el('p', '보관함은 이 브라우저에서만 암호화돼요. 마스터 비밀번호를 잊으면 저장한 값을 복구할 수 없어요.', 'vault-guide'),
      pw, again, submit,
    );
    box.addEventListener('submit', async event => {
      event.preventDefault();
      if (busy) return;
      const password = pw.value;
      if (password.length < MIN_PASSWORD) {
        notice.bad(`마스터 비밀번호는 ${MIN_PASSWORD}자 이상으로 정해 주세요.`);
        pw.focus();
        return;
      }
      if (password !== again.value) {
        notice.bad('마스터 비밀번호 확인이 달라요.');
        again.focus();
        return;
      }
      busy = true;
      submit.disabled = true;
      notice.busy('보관함을 만드는 중…');
      try {
        const salt = generateSalt();
        const kdfParams = { ...KDF_DEFAULTS };
        const kek = await deriveKekFromPassword(password, salt, kdfParams);
        const dek = generateDek();
        const wrapped = await wrapDek(dek, kek);
        const { data, error } = await createVaultMeta(client, { ownerId: owner, salt, kdfParams, wrappedDekPw: wrapped });
        if (error || !data) throw error ?? new Error('meta');
        meta = data;
        starting = true;
        unlock(dek);
        const token = ++version;
        const ok = await loadEntries(dek, token);
        starting = false;
        busy = false;
        if (disposed) return;
        if (!ok) { state = 'open'; drawOpen(); return; }
        state = 'open';
        notice.ok('보관함을 만들었어요.');
        drawOpen();
      } catch {
        starting = false;
        busy = false;
        submit.disabled = false;
        if (!disposed) notice.bad('보관함을 만들지 못했어요. 다시 눌러 주세요.');
      }
    });
    screen.replaceChildren(box);
    pw.focus?.();
  }

  function showLocked() {
    state = 'locked';
    version++;
    form = null;
    armed = null;
    entries = [];
    revealed.clear();
    const box = el('form', null, 'vault-panel vault-locked');
    box.setAttribute('aria-label', '보관함 잠금 해제');
    const pw = el('input', null, 'control vault-field');
    pw.type = 'password';
    pw.autocomplete = 'current-password';
    pw.placeholder = '마스터 비밀번호';
    pw.setAttribute('aria-label', '마스터 비밀번호');
    const submit = button('잠금 해제', { primary: true, submit: true });
    box.append(
      el('h2', '보관함 잠금 해제', 'vault-heading'),
      el('p', '마스터 비밀번호를 넣으면 15분 동안 열어 둬요.', 'vault-guide'),
      pw, submit,
    );
    box.addEventListener('submit', async event => {
      event.preventDefault();
      if (busy) return;
      const password = pw.value;
      if (!password) {
        notice.bad('마스터 비밀번호를 입력해 주세요.');
        pw.focus();
        return;
      }
      if (!meta) {
        notice.bad('보관함 정보를 불러오지 못했어요.');
        return;
      }
      busy = true;
      submit.disabled = true;
      notice.busy('잠금을 푸는 중…');
      try {
        const kdf = meta.kdf_params ?? KDF_DEFAULTS;
        const kek = await deriveKekFromPassword(password, fromBytea(meta.salt), kdf);
        const dek = await unwrapDek(fromBytea(meta.wrapped_dek_pw), fromBytea(meta.wrapped_dek_pw_iv), kek);
        starting = true;
        unlock(dek);
        const token = ++version;
        const ok = await loadEntries(dek, token);
        starting = false;
        busy = false;
        if (disposed) return;
        state = 'open';
        notice.ok('보관함을 열었어요.');
        if (ok) drawOpen();
        else { showLoadError(); }
      } catch {
        starting = false;
        busy = false;
        submit.disabled = false;
        if (disposed) return;
        pw.select?.();
        notice.bad('마스터 비밀번호가 맞지 않아요.');
      }
    });
    screen.replaceChildren(box);
    pw.focus?.();
  }

  function drawOpen() {
    state = 'open';
    const dek = getDek();
    if (!dek) { showLocked(); return; }
    const wrap = el('div', null, 'vault-open');
    const quickAdd = el('form', null, 'vault-quick-add');
    quickAdd.setAttribute('aria-label', '항목 빠른 추가');
    const keyInput = el('input', null, 'control vault-input');
    keyInput.type = 'text';
    keyInput.autocomplete = 'off';
    keyInput.spellcheck = false;
    keyInput.placeholder = '키 (예: OPENAI_API_KEY, 네이버 로그인)';
    keyInput.setAttribute('aria-label', '키');
    const quickValue = secretField('', '값', '값');
    const addButton = button('저장', { primary: true, small: true, submit: true });
    quickAdd.append(keyInput, quickValue.box, addButton);
    const toolbar = el('div', null, 'vault-toolbar');
    const search = searchBox('보관함');
    search.classList.add('vault-search');
    search.value = query;
    const lockButton = button('잠금', { small: true, className: 'button-quiet', onClick: () => { lock(); } });
    toolbar.append(search, lockButton);
    const formHost = el('div', null, 'vault-form-host');
    formHost.hidden = true;
    const list = el('ul', null, 'vault-list');
    list.setAttribute('aria-label', '보관함 항목');
    const empty = el('p', null, 'ui-empty vault-empty');
    empty.hidden = true;
    wrap.append(quickAdd, toolbar, formHost, list, empty);
    screen.replaceChildren(wrap);

    search.addEventListener('input', () => { query = search.value; drawList(); });

    function secretOf(entry) {
      return typeof entry.detail?.secret === 'string' ? entry.detail.secret : '';
    }

    // 값 입력칸: 기본은 password(가림), 옆 눈 아이콘으로 보이기/숨기기를 토글한다.
    function secretField(value, ariaLabel, placeholder) {
      const box = el('div', null, 'vault-secret-field');
      const input = el('input', null, 'control vault-input');
      input.type = 'password';
      input.autocomplete = 'off';
      input.spellcheck = false;
      input.setAttribute('aria-label', ariaLabel);
      if (placeholder) input.placeholder = placeholder;
      if (value) input.value = value;
      let shown = false;
      const eyeHost = el('span', null, 'vault-secret-eye');
      const paintEye = () => {
        const eye = iconButton(shown ? '값 숨기기' : '값 보기', shown ? EYE_OFF : EYE, {
          className: 'button button-icon vault-eye',
          hint: shown ? '값 숨기기' : '값 보기',
          onClick: () => {
            shown = !shown;
            input.type = shown ? 'text' : 'password';
            paintEye();
            input.focus();
          },
        });
        eye.setAttribute('aria-pressed', String(shown));
        eyeHost.replaceChildren(eye);
      };
      paintEye();
      box.append(input, eyeHost);
      return { box, input };
    }

    async function copyEntry(entry) {
      const value = secretOf(entry);
      if (!value) { notice.bad('복사할 값이 없어요.'); return; }
      try {
        await copySecret(value);
        notice.ok('복사했어요. 30초 뒤 클립보드에서 지워요.');
      } catch {
        notice.bad('클립보드에 복사하지 못했어요.');
      }
    }

    async function deleteEntry(entry) {
      try {
        const { error } = await deleteVaultEntry(client, entry.id);
        if (error) throw error;
        entries = entries.filter(item => item.id !== entry.id);
        revealed.delete(entry.id);
        if (form?.id === entry.id) closeForm();
        notice.ok('삭제했어요.');
        drawList();
      } catch {
        notice.bad('삭제하지 못했어요. 다시 눌러 주세요.');
        drawList();
      }
    }

    function closeForm() {
      form = null;
      formHost.hidden = true;
      formHost.replaceChildren();
    }

    function inputControl(type, value, ariaLabel, options = {}) {
      const input = el('input', null, 'control vault-input');
      input.type = type;
      input.autocomplete = options.autocomplete ?? 'off';
      input.setAttribute('aria-label', ariaLabel);
      if (value) input.value = value;
      if (options.placeholder) input.placeholder = options.placeholder;
      if (type === 'text') input.spellcheck = false;
      input.addEventListener('input', () => { if (form) form.dirty = true; });
      return input;
    }

    function openForm(entry) {
      form = { id: entry.id, dirty: false };
      formHost.hidden = false;
      renderForm(entry);
      formHost.scrollIntoView?.({ block: 'nearest' });
      formHost.querySelector('input')?.focus?.();
    }

    // 수정도 키·값 두 칸만 고친다. 기존 login·token 항목의 나머지 필드는 그대로 둔다.
    function renderForm(entry) {
      const initialKey = entry.overview?.title
        ?? [entry.overview?.site, entry.overview?.username].filter(Boolean).join(' ');
      const initialValue = typeof entry.detail?.secret === 'string' ? entry.detail.secret : '';
      const formNode = el('form', null, 'vault-form');
      formNode.setAttribute('aria-label', '항목 수정');
      const editKeyInput = inputControl('text', initialKey, '키', { placeholder: '키' });
      const editValue = secretField(initialValue, '값', '값');
      editValue.input.addEventListener('input', () => { if (form) form.dirty = true; });
      const grid = el('div', null, 'vault-edit-grid');
      grid.append(editKeyInput, editValue.box);
      const saveButton = button('저장', { primary: true, small: true, submit: true });
      const cancelButton = button('취소', { small: true, className: 'button-quiet', onClick: () => closeForm() });
      const actionsRow = el('div', null, 'vault-form-actions');
      actionsRow.append(cancelButton, saveButton);
      formNode.append(el('h3', '항목 수정', 'vault-form-title'), grid, actionsRow);
      let composing = false;
      let composedAt = 0;
      formNode.addEventListener('compositionstart', () => { composing = true; });
      formNode.addEventListener('compositionend', () => { composing = false; composedAt = Date.now(); });
      formNode.addEventListener('keydown', event => {
        if (event.key !== 'Enter' || event.target?.tagName !== 'INPUT') return;
        if (event.isComposing || composing || event.keyCode === 229) return; // 한글 IME 조합 확정용 Enter
        event.preventDefault();
        formNode.requestSubmit?.();
      });
      formNode.addEventListener('submit', async event => {
        event.preventDefault();
        if (busy || Date.now() - composedAt < 60) return;
        const key = editKeyInput.value.trim();
        const secret = editValue.input.value;
        if (!key) { notice.bad('키를 입력해 주세요.'); editKeyInput.focus(); return; }
        if (!secret) { notice.bad('값을 입력해 주세요.'); editValue.input.focus(); return; }
        const currentDek = getDek();
        if (!currentDek) { notice.bad('보관함이 잠겼어요. 다시 잠금을 풀어 주세요.'); return; }
        const overview = { ...(entry.overview ?? {}), title: key };
        const detail = { ...(entry.detail ?? {}), secret };
        const kind = entry.kind;
        busy = true;
        saveButton.disabled = true;
        notice.busy('저장하는 중…');
        try {
          const encOverview = await encryptJson(overview, currentDek);
          const encDetail = await encryptJson(detail, currentDek);
          const { data, error } = await updateVaultEntry(client, entry.id, { kind, overview: encOverview, detail: encDetail });
          if (error || !data) throw error ?? new Error('update');
          entries = sortEntries(entries.map(item => item.id === entry.id
            ? { ...item, kind, overview, detail, updated_at: data.updated_at ?? new Date().toISOString() }
            : item));
          busy = false;
          closeForm();
          notice.ok('수정했어요.');
          drawList();
        } catch {
          busy = false;
          saveButton.disabled = false;
          if (!disposed) notice.bad('저장하지 못했어요. 다시 눌러 주세요.');
        }
      });
      formNode.addEventListener('input', () => { if (form) form.dirty = true; });
      formHost.replaceChildren(formNode);
    }

    let quickComposing = false;
    let quickComposedAt = 0;
    quickAdd.addEventListener('compositionstart', () => { quickComposing = true; });
    quickAdd.addEventListener('compositionend', () => { quickComposing = false; quickComposedAt = Date.now(); });
    quickAdd.addEventListener('keydown', event => {
      if (event.key !== 'Enter' || event.target?.tagName !== 'INPUT') return;
      if (event.isComposing || quickComposing || event.keyCode === 229) return; // 한글 IME 조합 확정용 Enter
      event.preventDefault();
      quickAdd.requestSubmit?.();
    });
    quickAdd.addEventListener('submit', async event => {
      event.preventDefault();
      if (busy || Date.now() - quickComposedAt < 60) return;
      const key = keyInput.value.trim();
      const secret = quickValue.input.value;
      if (!key) { notice.bad('키를 입력해 주세요.'); keyInput.focus(); return; }
      if (!secret) { notice.bad('값을 입력해 주세요.'); quickValue.input.focus(); return; }
      const currentDek = getDek();
      if (!currentDek) { notice.bad('보관함이 잠겼어요. 다시 잠금을 풀어 주세요.'); return; }
      const overview = { title: key };
      const detail = { secret };
      busy = true;
      addButton.disabled = true;
      notice.busy('저장하는 중…');
      try {
        const encOverview = await encryptJson(overview, currentDek);
        const encDetail = await encryptJson(detail, currentDek);
        const { data, error } = await createVaultEntry(client, {
          ownerId: owner, kind: 'secret', overview: encOverview, detail: encDetail,
        });
        if (error || !data) throw error ?? new Error('create');
        entries = sortEntries([
          { id: data.id, kind: 'secret', overview, detail, updated_at: data.updated_at ?? new Date().toISOString() },
          ...entries,
        ]);
        keyInput.value = '';
        quickValue.input.value = '';
        busy = false;
        addButton.disabled = false;
        notice.ok('추가했어요.');
        drawList();
        keyInput.focus();
      } catch {
        busy = false;
        addButton.disabled = false;
        if (!disposed) notice.bad('저장하지 못했어요. 다시 눌러 주세요.');
      }
    });

    function row(entry) {
      const item = el('li', null, 'vault-row');
      item.dataset.id = entry.id;
      const main = el('div', null, 'vault-row-main');
      const titleLine = el('div', null, 'vault-row-title-line');
      titleLine.append(el('strong', entry.overview?.title || '(제목 없음)', 'vault-row-title'));
      // 새 항목은 모두 '비밀값'이라 배지를 붙이지 않는다. 예전 로그인·토큰 항목만 종류를 보여 준다.
      if (entry.kind !== 'secret') titleLine.append(el('span', KIND_LABEL[entry.kind] ?? entry.kind, 'vault-kind'));
      main.append(titleLine);
      const sub = [entry.overview?.site, entry.overview?.username].filter(Boolean).join(' · ');
      if (sub) main.append(el('span', sub, 'vault-row-sub'));
      const open = revealed.has(entry.id);
      const value = el('span', open ? secretOf(entry) || '—' : '••••••••', 'vault-row-secret');
      value.title = open ? '' : '값이 가려져 있어요';
      const eye = iconButton(open ? '값 숨기기' : '값 보기', open ? EYE_OFF : EYE, {
        className: 'button button-icon vault-eye',
        hint: open ? '값 숨기기' : '값 보기',
        onClick: () => {
          if (revealed.has(entry.id)) revealed.delete(entry.id);
          else revealed.add(entry.id);
          drawList();
        },
      });
      eye.setAttribute('aria-pressed', String(open));
      const copy = button('복사', { small: true, onClick: () => void copyEntry(entry) });
      const edit = button('수정', { small: true, className: 'button-quiet', onClick: () => openForm(entry) });
      const removing = armed === entry.id;
      const remove = button(removing ? '정말 삭제?' : '삭제', {
        small: true,
        className: 'button-quiet vault-remove',
        onClick: () => {
          if (armed !== entry.id) {
            armed = entry.id;
            drawList();
            return;
          }
          armed = null;
          void deleteEntry(entry);
        },
      });
      if (removing) remove.dataset.armed = '';
      const actions = el('div', null, 'vault-row-actions');
      actions.append(value, eye, copy, edit, remove);
      item.append(main, actions);
      return item;
    }

    function drawList() {
      if (disposed) return;
      const words = query.trim().toLowerCase();
      const shown = entries.filter(entry => !words || searchable(entry).includes(words));
      list.replaceChildren(...shown.map(row));
      empty.hidden = shown.length > 0;
      empty.textContent = entries.length
        ? '찾는 항목이 없어요.'
        : '보관함이 비어 있어요. 위 칸에 키와 값을 넣어 첫 항목을 추가해 보세요.';
    }

    drawList();
  }

  async function init() {
    showLoading();
    try {
      const { data, error } = await readVaultMeta(client);
      if (disposed) return;
      if (error) { showLoadError(); return; }
      meta = data;
      if (meta && isUnlocked()) await openWithSession();
      else if (meta) showLocked();
      else showSetup();
    } catch {
      if (!disposed) showLoadError();
    }
  }

  const unsubscribe = subscribe(status => {
    if (disposed) return;
    if (!status.unlocked) {
      if (state === 'open' && !starting) {
        showLocked();
        notice.info('보관함을 잠갔어요.');
      }
      return;
    }
    if (!starting && state !== 'open' && meta) void openWithSession();
  });

  void init();

  return {
    element,
    changed: () => Boolean(form?.dirty),
    dispose() {
      disposed = true;
      version++;
      unsubscribe();
      entries = [];
      revealed.clear();
      form = null;
    },
  };
}
