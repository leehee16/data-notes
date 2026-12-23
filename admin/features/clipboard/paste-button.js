// 붙여넣기 버튼: 자판 두 개(Ctrl V, 맥은 ⌘ V). 누르는 키가 검게 들어간다.
// 붙여넣기만 하고 저장하지 않는다(저장은 Enter). 휴대폰에서는 자판 대신 아이콘 하나.
const NS = 'http://www.w3.org/2000/svg';

export function modifierKey(platform = globalThis.navigator?.platform ?? '') {
  return /Mac|iPhone|iPad|iPod/.test(platform) ? {label:'⌘', key:'Meta'} : {label:'Ctrl', key:'Control'};
}

function svg(tag, attrs) {
  const node = document.createElementNS(NS, tag);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
  return node;
}

const editable = target => {
  const node = target instanceof Element ? target : target?.parentElement;
  return Boolean(node?.closest('input, textarea, select, [contenteditable=""], [contenteditable="true"]'));
};

// form: 화면에 보이는지 볼 입력 틀, field: 입력칸, onFail(message): 읽지 못했을 때.
export function createPasteButton({form, field, onFail}) {
  const modifier = modifierKey();
  const element = document.createElement('button');
  element.type = 'button';
  element.className = 'clipboard-paste';
  element.setAttribute('aria-label', '붙여넣기');
  element.title = `붙여넣기 (${modifier.label} V)`;
  const mod = document.createElement('kbd'), v = document.createElement('kbd');
  mod.textContent = modifier.label;
  v.textContent = 'V';
  const icon = svg('svg', {viewBox:'0 0 24 24', fill:'none', stroke:'currentColor', 'stroke-width':'2', 'stroke-linecap':'round',
    'stroke-linejoin':'round', 'aria-hidden':'true', class:'ui-icon'});
  icon.append(svg('path', {d:'M9 4h6v3H9zM9 5H6v15h12V5h-3M9 12h6M9 16h4'}));
  element.append(mod, v, icon);

  const press = (cap, down) => cap.toggleAttribute('data-down', down);
  const release = () => { press(mod, false); press(v, false); };
  // 화면에 보이고 다른 창(필터·편집)이 열려 있지 않을 때만 키를 듣는다.
  const active = () => form.isConnected && form.getClientRects().length > 0 && !document.querySelector('dialog[open]');
  let timer;
  function flash() {
    press(mod, true); press(v, true);
    clearTimeout(timer);
    timer = setTimeout(release, 220);
  }
  function insert(text) {
    field.focus();
    field.setRangeText(text, field.selectionStart, field.selectionEnd, 'end');
    field.dispatchEvent(new Event('input', {bubbles:true}));
  }

  const listeners = new AbortController(), {signal} = listeners;
  document.addEventListener('keydown', event => {
    if (!active()) return;
    if (event.key === modifier.key) press(mod, true);
    const held = event.ctrlKey || event.metaKey;
    if (event.code === 'KeyV' && (held || !editable(event.target))) press(v, true);
  }, {signal});
  document.addEventListener('keyup', event => {
    // 맥은 ⌘를 누른 채 V를 떼면 keyup이 오지 않아, ⌘를 뗄 때 둘 다 올린다.
    if (event.key === modifier.key) release();
    else if (event.code === 'KeyV') press(v, false);
  }, {signal});
  window.addEventListener('blur', release, {signal});
  document.addEventListener('paste', event => {
    if (!active() || (event.target !== field && editable(event.target))) return;
    const text = event.clipboardData?.getData('text/plain');
    if (!text) return;
    if (event.target === field) return; // 입력칸 안에서는 브라우저가 그대로 붙여넣는다.
    event.preventDefault();
    insert(text);
  }, {signal});

  element.addEventListener('click', async () => {
    flash();
    try {
      const text = await navigator.clipboard.readText();
      if (signal.aborted) return;
      if (!text) { onFail('클립보드에 붙여넣을 글이 없습니다.'); return; }
      insert(text);
    } catch {
      if (signal.aborted) return;
      field.focus();
      onFail(`클립보드를 읽지 못했습니다. ${modifier.label} V로 붙여넣어 주세요.`);
    }
  });

  return {element, dispose() { clearTimeout(timer); listeners.abort(); }};
}
