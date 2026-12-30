// 보관함 빠른 추가의 공통 부분: 키·값 입력칸, 자동완성 차단, 분류 선택 목록.
// 대시보드 카드(card.js)와 팝업(view.js)이 같은 입력 경험을 쓰도록 한 곳에 둔다.
import { el, icon } from '../../design/ui.js';
import { tip } from '../../design/tip.js';
import { getDek } from '../../shared/vault/session.js';
import { DEFAULT_CATEGORY, VAULT_CATEGORIES } from './categories.js';

export { VAULT_CATEGORIES, DEFAULT_CATEGORY } from './categories.js';

// 브라우저·비밀번호 관리자(1Password, LastPass, Bitwarden, Safari, Chrome)가
// 값 입력칸을 로그인·비밀번호 칸으로 알아보고 자동완성 팝업을 띄우지 않게 한다.
export function noAutofill(input, name) {
  input.type = 'text';
  input.name = name;
  input.autocomplete = 'off';
  input.autocapitalize = 'off';
  input.autocorrect = 'off';
  input.spellcheck = false;
  input.setAttribute('autocomplete', 'off');
  input.setAttribute('autocapitalize', 'off');
  input.setAttribute('autocorrect', 'off');
  input.setAttribute('spellcheck', 'false');
  input.setAttribute('data-1p-ignore', 'true');
  input.setAttribute('data-lpignore', 'true');
  input.setAttribute('data-bwignore', 'true');
  input.setAttribute('data-form-type', 'other');
  return input;
}

let sequence = 0;
// 자동완성이 쓰는 name이 매번 달라 저장된 로그인과 엮이지 않게, 화면마다 고유한 이름을 만든다.
export function entryName(kind) {
  sequence += 1;
  return `vault-entry-${kind}-${sequence.toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

// 값 입력칸: type="text"에 CSS(-webkit-text-security: disc)로 가린다. type="password"를 쓰지 않아
// 브라우저가 비밀번호 칸으로 보고 자동완성·저장 제안을 띄우는 일이 없다.
export function vaultValueInput({ className = '', name, placeholder = '값', label = '값' } = {}) {
  const input = el('input', null, ['control', 'vault-input', 'vault-masked', className].filter(Boolean).join(' '));
  input.placeholder = placeholder;
  input.setAttribute('aria-label', label);
  noAutofill(input, name ?? entryName('v'));
  return input;
}

export function vaultKeyInput({ className = '', name, placeholder = '키', label = '키' } = {}) {
  const input = el('input', null, ['control', 'vault-input', className].filter(Boolean).join(' '));
  input.placeholder = placeholder;
  input.setAttribute('aria-label', label);
  noAutofill(input, name ?? entryName('k'));
  return input;
}

const SEND_ARROW = 'M12 19V5m-6 6 6-6 6 6';
const COPY_ICON = 'M8 8h12v12H8zM16 8V4H4v12h4';

// 행 오른쪽의 복사 표시: 마우스를 올리면 복사 아이콘, 누르면 잠깐 체크가 된다(클립보드 카드와 같음).
export function copyFeedback() {
  const feedback = el('span', null, 'vault-copy-feedback');
  feedback.setAttribute('aria-hidden', 'true');
  feedback.append(icon(COPY_ICON, 'vault-copy-icon'), icon('check', 'vault-copy-check'));
  return feedback;
}

// 키·값 입력칸 하나(둥근 틀) + 바로 아래에 펼쳐지는 분류 선택 목록.
// 값 칸에 붙여넣기·Enter·저장을 누르면 분류를 고르고(기본 '비밀번호') Enter로 즉시 암호화 저장한다.
// onSave({ key, secret, category })는 암호화해 저장하고, 실패하면 throw한다.
export function createQuickAdd({ notice, onSave, isDisposed = () => false, label = '보관함 빠른 추가' }) {
  const form = el('form', null, 'vault-quick-add');
  form.setAttribute('autocomplete', 'off');
  form.setAttribute('aria-label', label);

  const keyInput = vaultKeyInput({ className: 'vault-entry-key', name: entryName('k') });
  const valueInput = vaultValueInput({ className: 'vault-entry-value', name: entryName('v') });
  const send = el('button', null, 'vault-entry-send');
  send.type = 'submit';
  send.setAttribute('aria-label', '저장');
  send.append(icon(SEND_ARROW, 'vault-entry-send-arrow'));
  tip(send, '저장');
  form.append(keyInput, valueInput, send);

  const picker = el('div', null, 'vault-category-picker');
  picker.hidden = true;
  picker.setAttribute('role', 'radiogroup');
  picker.setAttribute('aria-label', '분류 선택');
  const chips = VAULT_CATEGORIES.map((category, index) => {
    const chip = el('button', category.label, 'vault-category');
    chip.type = 'button';
    chip.setAttribute('role', 'radio');
    chip.addEventListener('click', () => {
      if (saving) return;
      selected = index;
      paint();
      void save();
    });
    return chip;
  });
  picker.append(...chips);

  let open = false;
  let selected = 0;
  let saving = false;
  let composing = false;
  let composedAt = 0;
  let pasteTimer = null;

  function syncSend() {
    send.disabled = saving || !keyInput.value.trim() || !valueInput.value;
  }
  function paint() {
    picker.hidden = !open;
    chips.forEach((chip, index) => {
      chip.setAttribute('aria-checked', String(open && index === selected));
      chip.tabIndex = index === selected ? 0 : -1;
    });
  }
  function select(index) {
    selected = (index + chips.length) % chips.length;
    paint();
    if (open) chips[selected].focus();
  }
  function openPicker() {
    if (open) { chips[selected].focus(); return; }
    open = true;
    selected = 0; // 기본은 첫 번째(비밀번호)
    paint();
    chips[selected].focus();
  }
  function closePicker(focusValue = true) {
    if (!open) return;
    open = false;
    paint();
    if (focusValue && !isDisposed()) valueInput.focus();
    else if (picker.contains(document.activeElement)) document.activeElement.blur?.();
  }
  function requestPick() {
    if (saving || isDisposed()) return;
    if (!keyInput.value.trim()) { notice.bad('키를 입력해 주세요.'); keyInput.focus(); return; }
    if (!valueInput.value) { notice.bad('값을 입력해 주세요.'); valueInput.focus(); return; }
    openPicker();
  }

  async function save() {
    if (saving || isDisposed()) return;
    const category = VAULT_CATEGORIES[selected] ?? DEFAULT_CATEGORY;
    const key = keyInput.value.trim();
    const secret = valueInput.value;
    if (!key) { notice.bad('키를 입력해 주세요.'); closePicker(); keyInput.focus(); return; }
    if (!secret) { notice.bad('값을 입력해 주세요.'); closePicker(); valueInput.focus(); return; }
    if (!getDek()) { notice.bad('보관함이 잠겼어요. 다시 잠금을 풀어 주세요.'); return; }
    saving = true;
    syncSend();
    notice.busy('저장하는 중…');
    try {
      await onSave({ key, secret, category });
      if (isDisposed()) return;
      keyInput.value = '';
      valueInput.value = '';
      saving = false;
      open = false;
      paint();
      syncSend();
      notice.ok('추가했어요.');
      keyInput.focus();
    } catch {
      if (isDisposed()) return;
      saving = false;
      syncSend();
      notice.bad('저장하지 못했어요. 다시 눌러 주세요.');
      chips[selected]?.focus();
    }
  }

  keyInput.addEventListener('input', syncSend);
  valueInput.addEventListener('input', syncSend);
  keyInput.addEventListener('input', () => { if (open) closePicker(false); });

  form.addEventListener('compositionstart', () => { composing = true; });
  form.addEventListener('compositionend', () => { composing = false; composedAt = Date.now(); });

  // 입력칸의 Enter: 한글 IME 조합 확정용 Enter는 거르고, 값이 다 있으면 분류 선택을 연다.
  form.addEventListener('keydown', event => {
    if (event.key !== 'Enter' || event.target?.tagName !== 'INPUT') return;
    if (event.isComposing || composing || event.keyCode === 229) return;
    event.preventDefault();
    if (saving || Date.now() - composedAt < 60) return;
    if (open) { void save(); return; }
    requestPick();
  });

  // 붙여넣기: 키가 있으면 바로 분류 선택을 열고, 비었으면 키 칸으로 보낸다.
  valueInput.addEventListener('paste', event => {
    if (saving) return;
    // 파일·이미지처럼 글이 아닌 것을 붙여넣으면 값이 비어 있으니 그대로 둔다.
    if (event.clipboardData && !event.clipboardData.getData('text/plain')) return;
    clearTimeout(pasteTimer);
    // 기본 붙여넣기가 끝난 뒤(같은 틱 다음) 값과 키를 보고 분류 선택을 열지 정한다.
    pasteTimer = setTimeout(() => {
      pasteTimer = null;
      if (isDisposed() || saving) return;
      if (!valueInput.value) return;
      if (keyInput.value.trim()) openPicker();
      else keyInput.focus();
    }, 0);
  });

  form.addEventListener('submit', event => {
    event.preventDefault();
    if (saving || isDisposed()) return;
    if (open) { void save(); return; }
    requestPick();
  });

  // 분류 목록: 화살표·Tab으로 옮기고 Enter로 저장, Escape로 접고 값 칸으로 돌아간다.
  picker.addEventListener('keydown', event => {
    if (!open) return;
    const { key } = event;
    if (key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      closePicker(true);
      return;
    }
    if (key === 'ArrowDown' || key === 'ArrowRight' || (key === 'Tab' && !event.shiftKey)) {
      event.preventDefault();
      select(selected + 1);
      return;
    }
    if (key === 'ArrowUp' || key === 'ArrowLeft' || (key === 'Tab' && event.shiftKey)) {
      event.preventDefault();
      select(selected - 1);
      return;
    }
    if (key === 'Enter') {
      if (event.isComposing || composing || event.keyCode === 229) return;
      event.preventDefault();
      void save();
    }
  });

  // 포커스가 입력 묶음 밖으로 나가면(다른 곳을 누르면) 분류 목록을 접는다. 저장 버튼만 예외(그대로 골라 저장).
  picker.addEventListener('focusout', event => {
    if (!open) return;
    const next = event.relatedTarget;
    if (next && (picker.contains(next) || next === send)) return;
    open = false;
    paint();
  });

  syncSend();
  paint();

  return {
    form,
    picker,
    keyInput,
    valueInput,
    send,
    focus() { keyInput.focus(); },
    // 잠기거나 화면을 떠날 때: 펼쳐 둔 목록을 접고 입력해 둔 비밀 값을 지운다.
    close() {
      open = false;
      paint();
      keyInput.value = '';
      valueInput.value = '';
      syncSend();
    },
    dispose() { clearTimeout(pasteTimer); pasteTimer = null; },
  };
}
