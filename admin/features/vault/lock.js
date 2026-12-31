// 보관함 잠김 화면(대시보드 카드와 팝업 공통): 가운데 자물쇠를 누르면 패스키로 연다.
// 패스키를 아직 연결하지 않았거나 이 기기에서 안 되면 마스터 비밀번호 칸을 보여 준다.
import { button, el, icon } from '../../design/ui.js';
import { deriveKekFromPassword, fromBytea, KDF_DEFAULTS, unwrapDek } from '../../shared/vault/crypto.js';
import { hasPasskeyUnlock, passkeySupported, unlockWithPasskey } from '../../shared/vault/passkey.js';

const LOCK_ICON = 'M6 11V7a6 6 0 0 1 12 0v4 M5 11h14v9H5z M12 15v2';

// getMeta(): 지금 vault_meta. onUnlock(dek): 열쇠를 세션에 넣고 화면을 연다.
export function createLockPanel({ getMeta, onUnlock, notice }) {
  const element = el('div', null, 'vault-lock');
  let busy = false;

  const lockButton = el('button', null, 'vault-lock-button');
  lockButton.type = 'button';
  lockButton.setAttribute('aria-label', '잠금 해제');
  lockButton.append(icon(LOCK_ICON, 'vault-lock-icon'));
  const hint = el('p', null, 'vault-lock-hint');
  const usePassword = button('마스터 비밀번호로 열기', { small: true, className: 'button-quiet', onClick: () => showPassword() });

  const form = el('form', null, 'vault-lock-form');
  form.setAttribute('aria-label', '보관함 잠금 해제');
  const pw = el('input', null, 'control vault-lock-input');
  pw.type = 'password';
  pw.autocomplete = 'current-password';
  pw.placeholder = '마스터 비밀번호';
  pw.setAttribute('aria-label', '마스터 비밀번호');
  const submit = button('잠금 해제', { primary: true, small: true, submit: true });
  form.append(pw, submit);

  const errorBox = el('p', null, 'vault-lock-error');
  errorBox.setAttribute('role', 'alert');
  element.append(lockButton, hint, usePassword, form, errorBox);

  const passkeyReady = () => passkeySupported() && hasPasskeyUnlock(getMeta());

  function showError(text) {
    errorBox.textContent = text;
    errorBox.hidden = !text;
  }

  function setBusy(on) {
    busy = on;
    lockButton.disabled = on;
    submit.disabled = on;
    pw.disabled = on;
  }

  // 처음 모습: 자물쇠만.
  function reset() {
    setBusy(false);
    pw.value = '';
    showError('');
    lockButton.hidden = false;
    hint.hidden = false;
    form.hidden = true;
    hint.textContent = passkeyReady() ? '눌러서 패스키로 열기' : '눌러서 잠금 해제';
    usePassword.hidden = !passkeyReady();
  }

  function showPassword(message = '') {
    lockButton.hidden = true;
    hint.hidden = true;
    usePassword.hidden = true;
    form.hidden = false;
    showError(message);
    pw.focus();
  }

  lockButton.addEventListener('click', async () => {
    if (busy) return;
    if (!passkeyReady()) { showPassword(); return; }
    showError('');
    setBusy(true);
    try {
      // 사파리는 누른 직후에만 패스키 창을 열어 주므로 그 앞에 다른 것을 기다리지 않는다.
      const dek = await unlockWithPasskey(getMeta());
      await onUnlock(dek);
      setBusy(false);
    } catch (error) {
      setBusy(false);
      // 창을 닫은 것과 이 기기에 패스키가 없는 것은 브라우저가 구분해 주지 않는다.
      if (error?.name === 'NotAllowedError' || error?.name === 'AbortError') showError('패스키를 확인하지 못했어요.');
      else showPassword('패스키로 열지 못했어요. 마스터 비밀번호를 넣어 주세요.');
    }
  });

  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (busy) return;
    const password = pw.value;
    const meta = getMeta();
    if (!password) { showError('마스터 비밀번호를 입력해 주세요.'); pw.focus(); return; }
    if (!meta) { showError('보관함 정보를 불러오지 못했어요.'); return; }
    showError('');
    setBusy(true);
    notice.busy('잠금을 푸는 중…');
    let dek;
    try {
      const kek = await deriveKekFromPassword(password, fromBytea(meta.salt), meta.kdf_params ?? KDF_DEFAULTS);
      dek = await unwrapDek(fromBytea(meta.wrapped_dek_pw), fromBytea(meta.wrapped_dek_pw_iv), kek);
    } catch {
      setBusy(false);
      notice.clear();
      showError('마스터 비밀번호가 맞지 않아요.');
      pw.select();
      return;
    }
    pw.value = '';
    notice.clear();
    await onUnlock(dek);
    setBusy(false);
  });

  reset();
  return { element, reset };
}
