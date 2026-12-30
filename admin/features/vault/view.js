// 보관함(팝업): 개인 비밀번호·토큰·API 키·계정 정보를 브라우저에서 암호화해 secret 스키마에 보관한다.
// 화면 상태는 셋: 최초 설정(setup) · 잠김(locked) · 열림(open). 15분이 지나면 세션이 잠근다.
// 팝업을 닫아도 열어 둔 세션은 남고, 대시보드 카드와는 admin/shared/vault/session.js 구독으로 맞춘다.
import { button, el, searchBox } from '../../design/ui.js';
import { createNotice } from '../../design/notice.js';
import {
  decryptJson, deriveKekFromPassword, encryptJson, fromBytea, generateDek, generateSalt,
  KDF_DEFAULTS, unwrapDek, wrapDek,
} from '../../shared/vault/crypto.js';
import { copySecret, getDek, isUnlocked, lock, subscribe, unlock } from '../../shared/vault/session.js';
import {
  createVaultEntry, createVaultMeta, deleteVaultEntry, listVaultEntries, readVaultMeta, updateVaultEntry,
} from '../../shared/vault/vault-api.js';
import { categoryLabelOf, overviewOf } from './categories.js';
import { copyFeedback, createQuickAdd, vaultKeyInput, vaultValueInput } from './entry.js';

export { vaultWidgets } from './card.js';

const MIN_PASSWORD = 8;

function sortEntries(rows) {
  return [...rows].sort((a, b) => String(b.updated_at ?? '').localeCompare(String(a.updated_at ?? '')));
}

function searchable(entry) {
  return [entry.overview?.title, entry.overview?.category, entry.overview?.site, entry.overview?.username]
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
  let form = null; // {id: string|null, dirty: boolean}
  let armed = null; // 삭제 두 번째 누름을 기다리는 항목 id
  let quickAdd = null; // 빠른 추가(키·값·분류 선택). 연 뒤에만 있다
  const copyTimers = new Map(); // 줄마다 복사 표시를 지우는 타이머
  function clearCopyTimers() {
    for (const timer of copyTimers.values()) clearTimeout(timer);
    copyTimers.clear();
  }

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
    clearCopyTimers();
    quickAdd?.dispose();
    quickAdd = null;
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
    // 클립보드 카드처럼 둥근 틀 안에 [키][값][저장]. 값 칸에 붙여넣거나 Enter를 누르면
    // 바로 아래에 분류 선택이 펼쳐지고, 고른 분류로 Enter를 누르면 암호화해 저장한다.
    quickAdd = createQuickAdd({
      notice, label: '항목 빠른 추가', isDisposed: () => disposed,
      onSave: async ({ key, secret, category }) => {
        const currentDek = getDek();
        if (!currentDek) throw new Error('locked');
        const overview = overviewOf(key, category);
        const detail = { secret };
        const encOverview = await encryptJson(overview, currentDek);
        const encDetail = await encryptJson(detail, currentDek);
        const { data, error } = await createVaultEntry(client, {
          ownerId: owner, kind: category.kind, overview: encOverview, detail: encDetail,
        });
        if (error || !data) throw error ?? new Error('create');
        entries = sortEntries([
          { id: data.id, kind: category.kind, overview, detail, updated_at: data.updated_at ?? new Date().toISOString() },
          ...entries,
        ]);
        if (disposed) return;
        armed = null;
        drawList();
      },
    });
    wrap.append(quickAdd.form, quickAdd.picker, toolbar, formHost, list, empty);
    screen.replaceChildren(wrap);

    search.addEventListener('input', () => { query = search.value; drawList(); });

    function secretOf(entry) {
      return typeof entry.detail?.secret === 'string' ? entry.detail.secret : '';
    }

    // 복사 버튼 없이 항목 칸을 누르면 바로 복사한다(클립보드 카드처럼). 30초 뒤 클립보드를 비운다.
    async function copyEntry(entry, node) {
      const value = secretOf(entry);
      if (!value) { notice.bad('복사할 값이 없어요.'); return; }
      if (node.hasAttribute('data-copy-pending')) return;
      node.setAttribute('data-copy-pending', '');
      try {
        await copySecret(value);
        if (disposed || !node.isConnected) return;
        clearTimeout(copyTimers.get(node));
        node.setAttribute('data-copied', '');
        copyTimers.set(node, setTimeout(() => {
          node.removeAttribute('data-copied');
          copyTimers.delete(node);
        }, 1500));
        notice.ok('복사했어요. 30초 뒤 클립보드에서 지워요.');
      } catch {
        if (!disposed) notice.bad('클립보드에 복사하지 못했어요.');
      } finally {
        node.removeAttribute('data-copy-pending');
      }
    }

    async function deleteEntry(entry) {
      try {
        const { error } = await deleteVaultEntry(client, entry.id);
        if (error) throw error;
        entries = entries.filter(item => item.id !== entry.id);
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

    function openForm(entry) {
      form = { id: entry.id, dirty: false };
      formHost.hidden = false;
      renderForm(entry);
      formHost.scrollIntoView?.({ block: 'nearest' });
      formHost.querySelector('input')?.focus?.();
    }

    // 수정도 키·값 두 칸만 고친다. 기존 login·token 항목의 나머지 필드·분류는 그대로 둔다.
    function renderForm(entry) {
      const initialKey = entry.overview?.title
        ?? [entry.overview?.site, entry.overview?.username].filter(Boolean).join(' ');
      const initialValue = typeof entry.detail?.secret === 'string' ? entry.detail.secret : '';
      const formNode = el('form', null, 'vault-form');
      formNode.setAttribute('autocomplete', 'off');
      formNode.setAttribute('aria-label', '항목 수정');
      // 수정 칸도 자동완성이 뜨지 않게 한다(값은 text + CSS 가림, 눈 아이콘 없음).
      const editKeyInput = vaultKeyInput({ placeholder: '키', label: '키' });
      editKeyInput.value = initialKey;
      const editValueInput = vaultValueInput({ placeholder: '값', label: '값' });
      editValueInput.value = initialValue;
      editKeyInput.addEventListener('input', () => { if (form) form.dirty = true; });
      editValueInput.addEventListener('input', () => { if (form) form.dirty = true; });
      const grid = el('div', null, 'vault-edit-grid');
      grid.append(editKeyInput, editValueInput);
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
        const secret = editValueInput.value;
        if (!key) { notice.bad('키를 입력해 주세요.'); editKeyInput.focus(); return; }
        if (!secret) { notice.bad('값을 입력해 주세요.'); editValueInput.focus(); return; }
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
      formHost.replaceChildren(formNode);
    }

    function row(entry) {
      const item = el('li', null, 'vault-row');
      item.dataset.id = entry.id;
      const title = entry.overview?.title || '(제목 없음)';
      // 복사 버튼은 없앴다. 항목 칸(줄) 전체를 누르면 바로 클립보드로 복사한다.
      const copy = el('button', null, 'vault-copy');
      copy.type = 'button';
      copy.setAttribute('aria-label', `${title} 복사`);
      copy.addEventListener('click', () => void copyEntry(entry, copy));
      const body = el('span', null, 'vault-row-body');
      body.append(el('strong', title, 'vault-row-title'));
      const meta = el('span', null, 'vault-row-meta');
      // 사용자가 고른 분류만 조용히 적는다. 비밀번호(기본값)와 예전 secret 항목은 생략.
      const category = categoryLabelOf(entry);
      if (category) meta.append(el('span', category, 'vault-row-category'));
      const legacy = [entry.overview?.site, entry.overview?.username].filter(Boolean).join(' · ');
      if (legacy) meta.append(el('span', legacy, 'vault-row-sub'));
      if (meta.childNodes.length) body.append(meta);
      copy.append(body, copyFeedback());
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
      item.append(copy, edit, remove);
      return item;
    }

    function drawList() {
      if (disposed) return;
      clearCopyTimers();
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
      clearCopyTimers();
      quickAdd?.dispose();
      quickAdd = null;
      entries = [];
      form = null;
    },
  };
}
