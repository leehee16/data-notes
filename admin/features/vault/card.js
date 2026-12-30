// 대시보드 카드 '보관함': 잠겨 있으면 마스터 비밀번호로 풀고, 열려 있으면 키·값 빠른 추가 + 최근 항목은 칸을 누르면 복사.
// 팝업과 같은 메모리 세션(admin/shared/vault/session.js)을 구독해 상태를 맞춘다. 주인 계정에만 나온다.
// 입력·분류 선택은 entry.js를 팝업과 같이 쓰고, 모양은 클립보드 카드와 한 세트다(clipboard.css·vault.css).
import { button, el } from '../../design/ui.js';
import { createNotice } from '../../design/notice.js';
import { createWidget } from '../../design/widget.js';
import { decryptJson, deriveKekFromPassword, encryptJson, fromBytea, KDF_DEFAULTS, unwrapDek } from '../../shared/vault/crypto.js';
import { copySecret, getDek, isUnlocked, subscribe, unlock } from '../../shared/vault/session.js';
import { createVaultEntry, listVaultEntries, readVaultMeta } from '../../shared/vault/vault-api.js';
import { categoryLabelOf, overviewOf } from './categories.js';
import { copyFeedback, createQuickAdd } from './entry.js';

const RECENT = 5;

function sortEntries(rows) {
  return [...rows].sort((a, b) => String(b.updated_at ?? '').localeCompare(String(a.updated_at ?? '')));
}

export function vaultWidgets(ctx) {
  if (!ctx.isOwner) return { widgets: [], dispose() {} };
  const popupHref = ctx.hrefOf?.('vault') ?? '/vault/';
  // 잠금 버튼은 팝업에만 둔다. 카드에는 제목·내용·왼쪽 아래 '전체 보기'(클립보드 카드와 같음)만.
  const widget = createWidget({
    id: 'vault', title: '보관함', className: 'vault-widget', state: 'loading',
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
  const recentList = el('ul', null, 'vault-widget-list');
  recentList.setAttribute('aria-label', '최근 항목');
  const recentEmpty = el('p', null, 'ui-empty vault-widget-empty');
  recentEmpty.hidden = true;
  let meta = null;
  let entries = [];
  let state = 'loading';
  let busy = false;
  let disposed = false;
  let version = 0;
  const copyTimers = new Map(); // 줄마다 복사 표시를 지우는 타이머

  // 클립보드 카드처럼 한 줄 둥근 틀 안에 [키][값][저장]. 값 칸에 붙여넣거나 Enter를 누르면
  // 바로 아래에 분류 선택이 펼쳐지고, 고른 분류로 Enter를 누르면 암호화해 저장한다.
  const quickAdd = createQuickAdd({
    notice, label: '보관함 빠른 추가', isDisposed: () => disposed,
    onSave: async ({ key, secret, category }) => {
      const dek = getDek();
      if (!dek) throw new Error('locked');
      const overview = overviewOf(key, category);
      const detail = { secret };
      const encOverview = await encryptJson(overview, dek);
      const encDetail = await encryptJson(detail, dek);
      const { data, error } = await createVaultEntry(ctx.client, {
        ownerId: ctx.owner, kind: category.kind, overview: encOverview, detail: encDetail,
      });
      if (error || !data) throw error ?? new Error('create');
      const entry = { id: data.id, kind: category.kind, overview, detail, updated_at: data.updated_at ?? new Date().toISOString() };
      entries = sortEntries([entry, ...entries]);
      if (disposed) return;
      widget.setCount(entries.length);
      drawRecent();
    },
  });
  openBox.append(quickAdd.form, quickAdd.picker, recentList, recentEmpty);
  lockedBox.hidden = true;
  openBox.hidden = true;
  widget.body.append(lockedBox, openBox);

  // 대시보드 카드의 '전체 보기': 클립보드 카드처럼 카드 왼쪽 아래에 둔다.
  const all = el('a', '전체 보기', 'vault-all');
  all.href = popupHref;
  widget.element.append(all);

  function showError(text) {
    errorBox.textContent = text;
    errorBox.hidden = !text;
  }

  function showLocked() {
    state = 'locked';
    widget.setState('ready');
    lockedBox.hidden = false;
    openBox.hidden = true;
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

  // 복사 버튼 없이 항목 칸을 누르면 바로 복사한다(클립보드 카드처럼). 30초 뒤 클립보드를 비운다.
  async function copyEntry(entry, row) {
    const value = typeof entry.detail?.secret === 'string' ? entry.detail.secret : '';
    if (!value) { notice.bad('복사할 값이 없어요.'); return; }
    if (row.hasAttribute('data-copy-pending')) return;
    row.setAttribute('data-copy-pending', '');
    try {
      await copySecret(value);
      if (disposed || !row.isConnected) return;
      clearTimeout(copyTimers.get(row));
      row.setAttribute('data-copied', '');
      copyTimers.set(row, setTimeout(() => {
        row.removeAttribute('data-copied');
        copyTimers.delete(row);
      }, 1500));
      notice.ok('복사했어요. 30초 뒤 클립보드에서 지워요.');
    } catch {
      if (!disposed) notice.bad('클립보드에 복사하지 못했어요.');
    } finally {
      row.removeAttribute('data-copy-pending');
    }
  }

  function drawRecent() {
    const shown = entries.slice(0, RECENT);
    recentList.replaceChildren(...shown.map(entry => {
      const item = el('li', null, 'vault-widget-row');
      const title = entry.overview?.title || '(제목 없음)';
      const copy = el('button', null, 'vault-widget-copy');
      copy.type = 'button';
      copy.setAttribute('aria-label', `${title} 복사`);
      const body = el('span', null, 'vault-widget-body');
      body.append(el('span', title, 'vault-widget-title'));
      // 분류는 사용자가 고른 것만 조용히. 비밀번호(기본값)와 예전 secret 항목은 적지 않는다.
      const category = categoryLabelOf(entry);
      if (category) body.append(el('span', category, 'vault-widget-sub'));
      copy.append(body, copyFeedback());
      copy.addEventListener('click', () => void copyEntry(entry, copy));
      item.append(copy);
      return item;
    }));
    recentEmpty.hidden = shown.length > 0;
    recentEmpty.textContent = '보관함이 비어 있어요. 위에 키와 값을 넣어 추가해 보세요.';
  }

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
      quickAdd.close();
      showLocked();
    }
  });

  void load();

  return {
    widgets: [{ key: 'vault', order: 15, name: '보관함', element: widget.element, tile: true }],
    dispose() {
      disposed = true;
      version++;
      for (const timer of copyTimers.values()) clearTimeout(timer);
      copyTimers.clear();
      quickAdd.dispose();
      stop();
    },
  };
}
