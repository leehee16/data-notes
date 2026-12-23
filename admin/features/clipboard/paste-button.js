// 붙여넣기 버튼(Ctrl V, 맥은 ⌘ V). 다른 버튼과 같은 버튼 하나. Ctrl을 누르면 테두리가 켜지고, V를 누르면 일반 버튼처럼 눌린다.
// 버튼과 Ctrl V는 같은 동작: 붙여넣고 바로 저장하고, 저장되면 버튼이 초록 체크로 바뀐다. 휴대폰에서는 글자 대신 아이콘.
import { pastedFiles } from './clipboard-files.js';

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

// 버튼으로 읽을 때: 글이 있으면 글, 없으면 이미지. read()가 없는 브라우저는 글만.
async function readClipboard() {
  if (!navigator.clipboard.read) return {text:await navigator.clipboard.readText(), files:[]};
  const items = await navigator.clipboard.read();
  const texts = [], files = [];
  for (const item of items) {
    if (item.types.includes('text/plain')) texts.push(await (await item.getType('text/plain')).text());
    else {
      const type = item.types.find(name => name.startsWith('image/'));
      if (type) files.push(new File([await item.getType(type)], '', {type}));
    }
  }
  const text = texts.join('\n');
  return {text, files:text ? [] : files};
}

// form: 화면에 보이는지 볼 입력 틀, field: 입력칸, onPasted(): 넣은 뒤 저장, onFiles(files): 이미지·파일 저장, onFail(message): 읽지 못했을 때, check: 저장 체크 그림(path).
export function createPasteButton({form, field, onPasted, onFiles, onFail, check}) {
  const modifier = modifierKey();
  const element = document.createElement('button');
  element.type = 'button';
  element.className = 'button clipboard-paste';
  element.setAttribute('aria-label', '붙여넣기');
  element.title = `붙여넣기 (${modifier.label} V)`;
  const label = document.createElement('span');
  label.className = 'clipboard-paste-label';
  label.textContent = `${modifier.label}\u00a0 V`; // 두 칸: 한 칸은 좁아서 붙어 보인다.
  const drawing = (className, d) => {
    const root = svg('svg', {viewBox:'0 0 24 24', fill:'none', stroke:'currentColor', 'stroke-width':'2', 'stroke-linecap':'round',
      'stroke-linejoin':'round', 'aria-hidden':'true', class:className});
    root.append(svg('path', {d}));
    return root;
  };
  element.append(label, drawing('ui-icon', 'M9 4h6v3H9zM9 5H6v15h12V5h-3M9 12h6M9 16h4'), drawing('clipboard-paste-check', check));

  const mark = (name, on) => element.toggleAttribute(name, on);
  const release = () => { mark('data-ctrl', false); mark('data-down', false); };
  // 화면에 보이고 다른 창(필터·편집)이 열려 있지 않을 때만 키를 듣는다.
  const active = () => form.isConnected && form.getClientRects().length > 0 && !document.querySelector('dialog[open]');
  let timer, savedTimer;
  function flash() {
    mark('data-down', true);
    clearTimeout(timer);
    timer = setTimeout(release, 220);
  }
  function showSaved() {
    clearTimeout(savedTimer);
    mark('data-saved', true);
    savedTimer = setTimeout(() => mark('data-saved', false), 1500);
  }
  function insert(text) {
    field.focus();
    field.setRangeText(text, field.selectionStart, field.selectionEnd, 'end');
    field.dispatchEvent(new Event('input', {bubbles:true}));
    onPasted();
  }

  const listeners = new AbortController(), {signal} = listeners;
  document.addEventListener('keydown', event => {
    if (!active()) return;
    if (event.key === modifier.key) mark('data-ctrl', true);
    const held = event.ctrlKey || event.metaKey;
    if (event.code === 'KeyV' && (held || !editable(event.target))) mark('data-down', true);
  }, {signal});
  document.addEventListener('keyup', event => {
    // 맥은 ⌘를 누른 채 V를 떼면 keyup이 오지 않아, ⌘를 뗄 때 둘 다 푼다.
    if (event.key === modifier.key) release();
    else if (event.code === 'KeyV') mark('data-down', false);
  }, {signal});
  window.addEventListener('blur', release, {signal});
  document.addEventListener('paste', event => {
    if (!active() || (event.target !== field && editable(event.target))) return;
    if (event.target === field) return; // 입력칸 안의 붙여넣기는 입력칸이 처리한다.
    const files = pastedFiles(event.clipboardData);
    if (files.length) {
      event.preventDefault();
      onFiles(files);
      return;
    }
    const text = event.clipboardData?.getData('text/plain');
    if (!text) return;
    event.preventDefault();
    insert(text);
  }, {signal});

  element.addEventListener('click', async () => {
    flash();
    try {
      const {text, files} = await readClipboard();
      if (signal.aborted) return;
      if (files.length) { onFiles(files); return; }
      if (!text) { onFail('클립보드에 붙여넣을 것이 없습니다.'); return; }
      insert(text);
    } catch {
      if (signal.aborted) return;
      field.focus();
      onFail(`클립보드를 읽지 못했습니다. ${modifier.label} V로 붙여넣어 주세요.`);
    }
  });

  return {element, showSaved, dispose() { clearTimeout(timer); clearTimeout(savedTimer); listeners.abort(); }};
}
