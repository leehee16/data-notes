// 붙여넣기 버튼: 자판 두 개(Ctrl V, 맥은 ⌘ V). 누르는 키가 검게 들어가고, 붙여넣는 순간 뾰족한 형광펜이 긋고 간다.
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

// 입력칸 둘레의 삐죽빼죽한 테두리와, 글자 위를 지나가는 지그재그 형광펜.
function sparkPaths(width, height, pad) {
  const jitter = () => Math.random() * 4;
  const edge = [];
  const side = (x1, y1, x2, y2, nx, ny) => {
    const steps = Math.max(2, Math.round(Math.hypot(x2 - x1, y2 - y1) / 11));
    for (let i = 0; i < steps; i++) {
      const out = i % 2 ? 6 + jitter() : -1;
      edge.push([x1 + (x2 - x1) * i / steps + nx * out, y1 + (y2 - y1) * i / steps + ny * out]);
    }
  };
  const right = pad + width, bottom = pad + height;
  side(pad, pad, right, pad, 0, -1);
  side(right, pad, right, bottom, 1, 0);
  side(right, bottom, pad, bottom, 0, 1);
  side(pad, bottom, pad, pad, -1, 0);
  const mark = [];
  for (let x = pad + 12, i = 0; x < right - 12; x += 9, i++) mark.push([x + jitter(), pad + height * (i % 2 ? .28 : .72) + jitter() - 2]);
  const path = points => 'M' + points.map(([x, y]) => x.toFixed(1) + ' ' + y.toFixed(1)).join('L');
  return {edge:path(edge) + 'Z', mark:path(mark)};
}

function spark(surface) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  surface.querySelector('.clipboard-spark')?.remove();
  const pad = 12, width = surface.offsetWidth, height = surface.offsetHeight;
  if (!width) return;
  const root = svg('svg', {class:'clipboard-spark', viewBox:`0 0 ${width + pad * 2} ${height + pad * 2}`, 'aria-hidden':'true'});
  const paths = sparkPaths(width, height, pad);
  root.append(svg('path', {class:'clipboard-spark-mark', d:paths.mark, pathLength:'1'}),
    svg('path', {class:'clipboard-spark-edge', d:paths.edge, pathLength:'1'}));
  surface.append(root);
  setTimeout(() => root.remove(), 900);
}

const editable = target => {
  const node = target instanceof Element ? target : target?.parentElement;
  return Boolean(node?.closest('input, textarea, select, [contenteditable=""], [contenteditable="true"]'));
};

// form: 효과를 그릴 입력 틀, field: 입력칸, onFail(message): 읽지 못했을 때.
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
    if (event.target === field) requestAnimationFrame(() => spark(form));
    else {
      event.preventDefault();
      insert(text);
      requestAnimationFrame(() => spark(form));
    }
  }, {signal});

  element.addEventListener('click', async () => {
    flash();
    try {
      const text = await navigator.clipboard.readText();
      if (signal.aborted) return;
      if (!text) { onFail('클립보드에 붙여넣을 글이 없습니다.'); return; }
      insert(text);
      spark(form);
    } catch {
      if (signal.aborted) return;
      field.focus();
      onFail(`클립보드를 읽지 못했습니다. ${modifier.label} V로 붙여넣어 주세요.`);
    }
  });

  return {element, dispose() { clearTimeout(timer); listeners.abort(); }};
}
