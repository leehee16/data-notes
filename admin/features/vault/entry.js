// 보관함 빠른 추가의 공통 부분: 키·값 입력칸, 자동완성 차단, 분류 선택 창.
// 대시보드 카드(card.js)와 팝업(view.js)이 같은 입력 경험을 쓰도록 한 곳에 둔다.
import { button, el, icon } from '../../design/ui.js';
import { popup } from '../../design/popup.js';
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

const COPY_ICON = 'M8 8h12v12H8zM16 8V4H4v12h4';

// 행 오른쪽의 복사 표시: 마우스를 올리면 복사 아이콘, 누르면 잠깐 체크가 된다(클립보드 카드와 같음).
export function copyFeedback() {
  const feedback = el('span', null, 'vault-copy-feedback');
  feedback.setAttribute('aria-hidden', 'true');
  feedback.append(icon(COPY_ICON, 'vault-copy-icon'), icon('check', 'vault-copy-check'));
  return feedback;
}

// 키 칸, 값 칸, 저장 버튼을 위에서 아래로 놓는다. 키와 값을 모두 넣고 Enter·저장을 누르거나 값을 붙여넣으면
// 분류 선택 창이 뜨고(기본 '비밀번호'), 고르면 바로 암호화해 저장한다.
// onSave({ key, secret, category })는 암호화해 저장하고, 실패하면 throw한다.
export function createQuickAdd({ notice, onSave, isDisposed = () => false, label = '보관함 빠른 추가' }) {
  const form = el('form', null, 'vault-quick-add');
  form.setAttribute('autocomplete', 'off');
  form.setAttribute('aria-label', label);

  const keyInput = vaultKeyInput({ className: 'vault-entry-key', name: entryName('k'), placeholder: '' });
  const valueInput = vaultValueInput({ className: 'vault-entry-value', name: entryName('v'), placeholder: '' });
  const send = button('저장', { primary: true, submit: true, className: 'vault-entry-send' });
  // 칸마다 테두리를 두고 이름을 칸 안 왼쪽에 적는다. 이름을 눌러도 그 칸에 들어간다.
  const line = (name, input) => {
    const row = el('label', null, 'vault-line');
    row.append(el('span', name, 'vault-line-name'), input);
    return row;
  };
  form.append(line('키', keyInput), line('값', valueInput), send);

  let picker = null; // 열려 있는 분류 선택 창
  let saving = false;
  let composing = false;
  let composedAt = 0;
  let pasteTimer = null;

  function syncSend() {
    send.disabled = saving || !keyInput.value.trim() || !valueInput.value;
  }

  function closePicker() {
    const box = picker;
    picker = null;
    box?.close();
  }

  function openPicker() {
    if (picker) return;
    const box = popup({ title: '분류 선택', className: 'vault-picker-popup', onClose() {
      box.element.remove();
      if (picker !== box) return; // 저장하거나 잠기면서 닫은 것
      picker = null;
      if (!isDisposed()) valueInput.focus();
    } });
    const list = el('div', null, 'vault-category-picker');
    list.setAttribute('role', 'group');
    list.setAttribute('aria-label', '분류');
    const chips = VAULT_CATEGORIES.map(category => {
      const chip = el('button', category.label, 'vault-category');
      chip.type = 'button';
      chip.addEventListener('click', () => { closePicker(); void save(category); });
      return chip;
    });
    list.append(...chips);
    // 화살표로도 옮긴다. 누르고 있던 Enter가 되풀이되어 바로 골라지지는 않게 한다.
    list.addEventListener('keydown', event => {
      if (event.key === 'Enter' && event.repeat) { event.preventDefault(); return; }
      const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[event.key];
      if (!step) return;
      event.preventDefault();
      const at = chips.indexOf(event.target);
      chips[(at + step + chips.length) % chips.length].focus();
    });
    box.body.append(list);
    picker = box;
    box.open(chips[0]);
  }

  function requestPick() {
    if (saving || isDisposed()) return;
    if (!keyInput.value.trim()) { notice.bad('키를 입력해 주세요.'); keyInput.focus(); return; }
    if (!valueInput.value) { notice.bad('값을 입력해 주세요.'); valueInput.focus(); return; }
    openPicker();
  }

  async function save(category = DEFAULT_CATEGORY) {
    if (saving || isDisposed()) return;
    const key = keyInput.value.trim();
    const secret = valueInput.value;
    if (!key) { notice.bad('키를 입력해 주세요.'); keyInput.focus(); return; }
    if (!secret) { notice.bad('값을 입력해 주세요.'); valueInput.focus(); return; }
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
      syncSend();
      notice.ok('추가했어요.');
      keyInput.focus();
    } catch {
      if (isDisposed()) return;
      saving = false;
      syncSend();
      notice.bad('저장하지 못했어요. 다시 눌러 주세요.');
      valueInput.focus();
    }
  }

  keyInput.addEventListener('input', syncSend);
  valueInput.addEventListener('input', syncSend);

  form.addEventListener('compositionstart', () => { composing = true; });
  form.addEventListener('compositionend', () => { composing = false; composedAt = Date.now(); });

  // 입력칸의 Enter: 한글 IME 조합 확정용 Enter는 거르고, 값이 다 있으면 분류 선택 창을 연다.
  form.addEventListener('keydown', event => {
    if (event.key !== 'Enter' || event.target?.tagName !== 'INPUT') return;
    if (event.isComposing || composing || event.keyCode === 229) return;
    event.preventDefault();
    if (saving || Date.now() - composedAt < 60) return;
    requestPick();
  });

  // 붙여넣기: 키가 있으면 바로 분류 선택 창을 열고, 비었으면 키 칸으로 보낸다.
  valueInput.addEventListener('paste', event => {
    if (saving) return;
    // 파일·이미지처럼 글이 아닌 것을 붙여넣으면 값이 비어 있으니 그대로 둔다.
    if (event.clipboardData && !event.clipboardData.getData('text/plain')) return;
    clearTimeout(pasteTimer);
    // 기본 붙여넣기가 끝난 뒤(같은 틱 다음) 값과 키를 보고 창을 열지 정한다.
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
    requestPick();
  });

  syncSend();

  return {
    form,
    keyInput,
    valueInput,
    send,
    focus() { keyInput.focus(); },
    // 잠기거나 화면을 떠날 때: 열어 둔 창을 닫고 입력해 둔 비밀 값을 지운다.
    close() {
      closePicker();
      keyInput.value = '';
      valueInput.value = '';
      syncSend();
    },
    dispose() { clearTimeout(pasteTimer); pasteTimer = null; closePicker(); },
  };
}
