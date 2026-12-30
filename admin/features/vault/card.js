// 대시보드 카드 '보관함': 잠겨 있으면 마스터 비밀번호로 풀고, 열려 있으면 키·값 빠른 추가 + 최근 5개 원클릭 복사.
// 팝업과 같은 메모리 세션(admin/shared/vault/session.js)을 구독해 상태를 맞춘다. 주인 계정에만 나온다.
import { button, el, icon, iconButton } from '../../design/ui.js';
import { createNotice } from '../../design/notice.js';
import { createWidget } from '../../design/widget.js';
import { tip } from '../../design/tip.js';
import { decryptJson, deriveKekFromPassword, encryptJson, fromBytea, KDF_DEFAULTS, unwrapDek } from '../../shared/vault/crypto.js';
import { copySecret, getDek, isUnlocked, lock, subscribe, unlock } from '../../shared/vault/session.js';
import { createVaultEntry, listVaultEntries, readVaultMeta } from '../../shared/vault/vault-api.js';

const RECENT = 5;
const KIND_LABEL = { login: '로그인', token: '토큰', secret: '비밀값' };
const EYE = 'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z';
const EYE_OFF = 'M3 3l18 18 M10.6 10.6a2 2 0 0 0 2.8 2.8 M9.9 5.2A10.6 10.6 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-3.2 4.1 M6.6 6.6C3.7 8.6 2 12 2 12s3.5 7 10 7a9.7 9.7 0 0 0 4.1-.9';
const SEND_ARROW = 'M12 19V5m-6 6 6-6 6 6';

function sortEntries(rows) {
  return [...rows].sort((a, b) => String(b.updated_at ?? '').localeCompare(String(a.updated_at ?? '')));
}

export function vaultWidgets(ctx) {
  if (!ctx.isOwner) return { widgets: [], dispose() {} };
  const popupHref = ctx.hrefOf?.('vault') ?? '/vault/';
  const lockButton = button('잠금', { small: true, className: 'button-quiet', onClick: () => { lock(); } });
  lockButton.hidden = true;
  const widget = createWidget({
    id: 'vault', title: '보관함', className: 'vault-widget', actions: [lockButton],
    moreHref: popupHref, moreLabel: '전체 보기', state: 'loading',
  });
  const notice = createNotice(widget.element);

  const lockedBox = el('form', null, 'vault-widget-lock');
  lockedBox.setAttribute('aria-label', '보관함 잠금 해제');
  const pwInput = el('input', null, 'control vault-widget-input');
  pwInput.type = 'password';
  pwInput.autocomplete = 'current-password';
  pwInput.placeholder = '마스터 비밀번호';
  pwInput.setAttribute('aria-label', '마스터 비밀번호');
  const unlockButton = button('잠금 해제', { primary: true, small: true, submit: true });
  const errorBox = el('p', null, 'vault-widget-error');
  errorBox.setAttribute('role', 'alert');
  errorBox.hidden = true;
  lockedBox.append(pwInput, unlockButton, errorBox);

  const openBox = el('div', null, 'vault-widget-open');
  // 클립보드 카드처럼 한 줄 둥근 틀 안에 [키][값][저장]을 나란히 둔다.
  const quickAdd = el('form', null, 'vault-widget-quick-add');
  quickAdd.setAttribute('aria-label', '보관함 빠른 추가');
  const keyInput = el('input', null, 'control vault-widget-key');
  keyInput.type = 'text';
  keyInput.autocomplete = 'off';
  keyInput.spellcheck = false;
  keyInput.placeholder = '키';
  keyInput.setAttribute('aria-label', '키');
  const valueBox = el('div', null, 'vault-widget-value');
  const valueInput = el('input', null, 'control vault-widget-secret');
  valueInput.type = 'password';
  valueInput.autocomplete = 'off';
  valueInput.spellcheck = false;
  valueInput.placeholder = '값';
  valueInput.setAttribute('aria-label', '값');
  let shown = false;
  const eyeHost = el('span', null, 'vault-widget-eye');
  function paintEye() {
    const eye = iconButton(shown ? '값 숨기기' : '값 보기', shown ? EYE_OFF : EYE, {
      className: 'button button-icon vault-widget-eye-button',
      hint: shown ? '값 숨기기' : '값 보기',
      onClick: () => {
        shown = !shown;
        valueInput.type = shown ? 'text' : 'password';
        paintEye();
        valueInput.focus();
      },
    });
    eye.setAttribute('aria-pressed', String(shown));
    eyeHost.replaceChildren(eye);
  }
  paintEye();
  valueBox.append(valueInput, eyeHost);
  const saveButton = el('button', null, 'vault-widget-send');
  saveButton.type = 'submit';
  saveButton.setAttribute('aria-label', '저장');
  saveButton.append(icon(SEND_ARROW, 'vault-widget-send-arrow'));
  tip(saveButton, '저장');
  quickAdd.append(keyInput, valueBox, saveButton);

  const recentList = el('ul', null, 'vault-widget-list');
  recentList.setAttribute('aria-label', '최근 항목');
  const recentEmpty = el('p', null, 'ui-empty vault-widget-empty');
  recentEmpty.hidden = true;
  openBox.append(quickAdd, recentList, recentEmpty);
  lockedBox.hidden = true;
  openBox.hidden = true;
  widget.body.append(lockedBox, openBox);

  let meta = null;
  let entries = [];
  let state = 'loading';
  let busy = false;
  let saving = false;
  let disposed = false;
  let version = 0;

  function syncSend() {
    saveButton.disabled = saving || !keyInput.value.trim() || !valueInput.value;
  }
  syncSend();

  function showError(text) {
    errorBox.textContent = text;
    errorBox.hidden = !text;
  }

  function showLocked() {
    state = 'locked';
    widget.setState('ready');
    lockedBox.hidden = false;
    openBox.hidden = true;
    lockButton.hidden = true;
    widget.setCount(null);
    showError('');
  }

  function setBusy(on) {
    busy = on;
    unlockButton.disabled = on;
    pwInput.disabled = on;
  }

  async function openWithSession() {
    const dek = getDek();
    if (!dek) { showLocked(); return; }
    const token = ++version;
    try {
      const { data, error } = await listVaultEntries(ctx.client);
      if (disposed || token !== version) return;
      if (error) throw error;
      const rows = [];
      for (const row of data ?? []) {
        try {
          const overview = await decryptJson(row.overview_ct, row.overview_iv, dek);
          const detail = await decryptJson(row.detail_ct, row.detail_iv, dek);
          rows.push({ id: row.id, kind: row.kind, overview, detail, updated_at: row.updated_at });
        } catch {}
      }
      if (disposed || token !== version) return;
      entries = sortEntries(rows);
      state = 'open';
      widget.setState('ready');
      lockedBox.hidden = true;
      openBox.hidden = false;
      lockButton.hidden = false;
      widget.setCount(entries.length);
      drawRecent();
    } catch {
      if (!disposed && token === version) {
        widget.setState('error', { message: '보관함 항목을 불러오지 못했어요.', retry: () => void openWithSession() });
      }
    }
  }

  async function load() {
    widget.setState('loading');
    lockedBox.hidden = true;
    openBox.hidden = true;
    lockButton.hidden = true;
    widget.setCount(null);
    try {
      const { data, error } = await readVaultMeta(ctx.client);
      if (disposed) return;
      if (error) {
        widget.setState('error', { message: '보관함을 불러오지 못했어요.', retry: () => void load() });
        return;
      }
      meta = data;
      if (!meta) {
        state = 'empty';
        widget.setState('empty', { message: '보관함을 아직 만들지 않았어요. 팝업에서 마스터 비밀번호를 설정하세요.' });
        return;
      }
      if (isUnlocked()) await openWithSession();
      else showLocked();
    } catch {
      if (!disposed) widget.setState('error', { message: '보관함을 불러오지 못했어요.', retry: () => void load() });
    }
  }

  async function copyEntry(entry) {
    const value = typeof entry.detail?.secret === 'string' ? entry.detail.secret : '';
    if (!value) { notice.bad('복사할 값이 없어요.'); return; }
    try {
      await copySecret(value);
      notice.ok('복사했어요. 30초 뒤 클립보드에서 지워요.');
    } catch {
      notice.bad('클립보드에 복사하지 못했어요.');
    }
  }

  function drawRecent() {
    const shown = entries.slice(0, RECENT);
    recentList.replaceChildren(...shown.map(entry => {
      const item = el('li', null, 'vault-widget-row');
      const main = el('div', null, 'vault-widget-main');
      const sub = [KIND_LABEL[entry.kind] ?? entry.kind, entry.overview?.site, entry.overview?.username]
        .filter(Boolean).join(' · ');
      main.append(el('strong', entry.overview?.title || '(제목 없음)', 'vault-widget-title'), el('span', sub, 'vault-widget-sub'));
      const copy = button('복사', { small: true, onClick: () => void copyEntry(entry) });
      item.append(main, copy);
      return item;
    }));
    recentEmpty.hidden = shown.length > 0;
    recentEmpty.textContent = '보관함이 비어 있어요. 위에 키와 값을 넣어 추가해 보세요.';
  }

  keyInput.addEventListener('input', syncSend);
  valueInput.addEventListener('input', syncSend);

  let composing = false;
  let composedAt = 0;
  quickAdd.addEventListener('compositionstart', () => { composing = true; });
  quickAdd.addEventListener('compositionend', () => { composing = false; composedAt = Date.now(); });
  quickAdd.addEventListener('keydown', event => {
    if (event.key !== 'Enter' || event.target?.tagName !== 'INPUT') return;
    if (event.isComposing || composing || event.keyCode === 229) return; // 한글 IME 조합 확정용 Enter
    event.preventDefault();
    quickAdd.requestSubmit?.();
  });
  quickAdd.addEventListener('submit', async event => {
    event.preventDefault();
    if (saving || Date.now() - composedAt < 60) return;
    const key = keyInput.value.trim();
    const secret = valueInput.value;
    if (!key) { notice.bad('키를 입력해 주세요.'); keyInput.focus(); return; }
    if (!secret) { notice.bad('값을 입력해 주세요.'); valueInput.focus(); return; }
    const dek = getDek();
    if (!dek) { notice.bad('보관함이 잠겼어요. 다시 잠금을 풀어 주세요.'); return; }
    const overview = { title: key };
    const detail = { secret };
    saving = true;
    syncSend();
    notice.busy('저장하는 중…');
    try {
      const encOverview = await encryptJson(overview, dek);
      const encDetail = await encryptJson(detail, dek);
      const { data, error } = await createVaultEntry(ctx.client, {
        ownerId: ctx.owner, kind: 'secret', overview: encOverview, detail: encDetail,
      });
      if (error || !data) throw error ?? new Error('create');
      if (disposed) return;
      entries = sortEntries([
        { id: data.id, kind: 'secret', overview, detail, updated_at: data.updated_at ?? new Date().toISOString() },
        ...entries,
      ]);
      keyInput.value = '';
      valueInput.value = '';
      saving = false;
      syncSend();
      widget.setCount(entries.length);
      drawRecent();
      notice.ok('추가했어요.');
      keyInput.focus();
    } catch {
      if (disposed) return;
      saving = false;
      syncSend();
      notice.bad('저장하지 못했어요. 다시 눌러 주세요.');
    }
  });

  lockedBox.addEventListener('submit', async event => {
    event.preventDefault();
    if (busy) return;
    const password = pwInput.value;
    if (!password) { showError('마스터 비밀번호를 입력해 주세요.'); pwInput.focus(); return; }
    if (!meta) { showError('보관함 정보를 불러오지 못했어요.'); return; }
    showError('');
    setBusy(true);
    notice.busy('잠금을 푸는 중…');
    try {
      const kek = await deriveKekFromPassword(password, fromBytea(meta.salt), meta.kdf_params ?? KDF_DEFAULTS);
      const dek = await unwrapDek(fromBytea(meta.wrapped_dek_pw), fromBytea(meta.wrapped_dek_pw_iv), kek);
      setBusy(false);
      unlock(dek);
      if (disposed) return;
      notice.clear();
    } catch {
      setBusy(false);
      notice.clear();
      if (!disposed) showError('마스터 비밀번호가 맞지 않아요.');
    }
  });

  const stop = subscribe(status => {
    if (disposed) return;
    if (status.unlocked) {
      if (state !== 'open') {
        if (meta) void openWithSession();
        else void load();
      }
      return;
    }
    if (state === 'open') {
      version++;
      entries = [];
      showLocked();
    }
  });

  void load();

  return {
    widgets: [{ key: 'vault', order: 15, name: '보관함', element: widget.element, tile: true }],
    dispose() {
      disposed = true;
      version++;
      stop();
    },
  };
}
