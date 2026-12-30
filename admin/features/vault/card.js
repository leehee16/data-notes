// 대시보드 카드 '보관함': 잠겨 있으면 마스터 비밀번호로 풀고, 열려 있으면 빠른 검색 + 최근 5개 원클릭 복사.
// 팝업과 같은 메모리 세션(admin/shared/vault/session.js)을 구독해 상태를 맞춘다. 주인 계정에만 나온다.
import { button, el, searchBox } from '../../design/ui.js';
import { createNotice } from '../../design/notice.js';
import { createWidget } from '../../design/widget.js';
import { decryptJson, deriveKekFromPassword, fromBytea, KDF_DEFAULTS, unwrapDek } from '../../shared/vault/crypto.js';
import { copySecret, getDek, isUnlocked, lock, subscribe, unlock } from '../../shared/vault/session.js';
import { listVaultEntries, readVaultMeta } from '../../shared/vault/vault-api.js';

const RECENT = 5;
const KIND_LABEL = { login: '로그인', token: '토큰', secret: '비밀값' };

export function vaultWidgets(ctx) {
  if (!ctx.isOwner) return { widgets: [], dispose() {} };
  const popupHref = ctx.hrefOf?.('vault') ?? '/vault/';
  const lockButton = button('잠금', { small: true, className: 'button-quiet', onClick: () => { lock(); } });
  lockButton.hidden = true;
  const widget = createWidget({
    id: 'vault', title: '보관함', className: 'vault-widget', actions: [lockButton],
    moreHref: popupHref, moreLabel: '팝업 열기', state: 'loading',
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
  const search = searchBox('보관함');
  search.classList.add('vault-widget-search');
  const recentList = el('ul', null, 'vault-widget-list');
  recentList.setAttribute('aria-label', '최근 항목');
  const recentEmpty = el('p', null, 'ui-empty vault-widget-empty');
  recentEmpty.hidden = true;
  openBox.append(search, recentList, recentEmpty);
  lockedBox.hidden = true;
  openBox.hidden = true;
  widget.body.append(lockedBox, openBox);

  let meta = null;
  let entries = [];
  let state = 'loading';
  let busy = false;
  let disposed = false;
  let version = 0;
  let query = '';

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
    widget.more.textContent = '팝업 열기';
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
      entries = rows.sort((a, b) => String(b.updated_at ?? '').localeCompare(String(a.updated_at ?? '')));
      state = 'open';
      widget.setState('ready');
      lockedBox.hidden = true;
      openBox.hidden = false;
      lockButton.hidden = false;
      widget.more.textContent = '전체 열기';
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
    widget.more.textContent = '팝업 열기';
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
    const words = query.trim().toLowerCase();
    const shown = entries.filter(entry => {
      if (!words) return true;
      const text = [entry.overview?.title, entry.overview?.site, entry.overview?.username]
        .filter(Boolean).join(' ').toLowerCase();
      return text.includes(words);
    }).slice(0, RECENT);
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
    recentEmpty.textContent = entries.length ? '찾는 항목이 없어요.' : '보관함이 비어 있어요. 팝업에서 키와 값을 넣어 보세요.';
  }

  search.addEventListener('input', () => { query = search.value; drawRecent(); });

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
