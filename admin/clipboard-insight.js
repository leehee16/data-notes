// 클립보드 정리 결과(clipboard_item_insights) 읽기와 그리기.
// 정리는 홈서버 n8n "클립보드 AI 정리 v2"가 5분마다 모든 항목에 대해 함. 보관함과는 상관없음.

export const insightColumns = 'clipboard_item_id,status,source,category,title,summary,project,commands,hosts,urls,people,tags,' +
  'action_text,depends_on,sensitivity,dedupe_key,keep,needs_context,confidence,updated_at';

export const categoryLabels = {
  command:'명령어', access_info:'접속 정보', link:'링크', idea:'아이디어', todo:'할 일',
  personal_value:'자주 쓰는 값', note:'메모', reference:'참고', person:'사람', test:'잡음',
};
// 원문을 고정폭 글꼴로 보여줄 분류
export const codeCategories = new Set(['command', 'access_info']);
const sensitivityLabels = {internal_address:'내부 주소', secret:'비밀값 가림'};
const ns = 'http://www.w3.org/2000/svg';

function el(tag, text, className) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (className) node.className = className;
  return node;
}
function icon(className, d) {
  const svg = document.createElementNS(ns, 'svg');
  for (const [k, v] of Object.entries({viewBox:'0 0 24 24', fill:'none', stroke:'currentColor', 'stroke-width':'2',
    'stroke-linecap':'round', 'stroke-linejoin':'round', 'aria-hidden':'true', class:className})) svg.setAttribute(k, v);
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', d);
  svg.append(path);
  return svg;
}
const copyIcon = () => icon('clipboard-insight-copy-icon', 'M8 8h12v12H8zM16 8V4H4v12h4');
const checkIcon = () => icon('clipboard-insight-copy-check', 'm20 6-11 11-5-5');

// 화면에 보이는 항목들의 정리 결과를 한 번에 읽음. ids는 clipboard_items.id
export async function loadInsights(client, ids, signal) {
  const map = new Map();
  const unique = [...new Set(ids.filter(Boolean))];
  for (let i = 0; i < unique.length; i += 150) {
    const {data, error} = await client.from('clipboard_item_insights').select(insightColumns)
      .in('clipboard_item_id', unique.slice(i, i + 150)).eq('status', 'done').abortSignal(signal);
    if (error) throw error;
    for (const row of data ?? []) map.set(row.clipboard_item_id, row);
  }
  return map;
}

// 분류 필터: 그 분류로 정리된 항목 id 목록 (개인 보관함 규모라 한 번에 읽음)
export async function idsForCategory(client, category, signal) {
  const {data, error} = await client.from('clipboard_item_insights').select('clipboard_item_id')
    .eq('status', 'done').eq('category', category).limit(1000).abortSignal(signal);
  if (error) throw error;
  return (data ?? []).map(row => row.clipboard_item_id);
}

// 분류 칩 줄: 개수가 있는 분류만, 휴대폰에서는 옆으로 밀어서 봄
export function createCategoryFilter(client, onChange) {
  const bar = el('div', null, 'clipboard-categories');
  bar.setAttribute('role', 'group');
  bar.setAttribute('aria-label', '분류로 거르기');
  let current = '';
  let counts = new Map();
  function chip(value, label, count) {
    const button = el('button', null, 'chip clipboard-category-chip');
    button.type = 'button';
    button.dataset.value = value;
    button.append(el('span', label));
    if (count != null) button.append(el('span', String(count), 'clipboard-category-count'));
    button.setAttribute('aria-pressed', String(value === current));
    button.addEventListener('click', () => {
      if (value === current) return;
      current = value;
      for (const b of bar.children) b.setAttribute('aria-pressed', String(b.dataset.value === current));
      onChange(value);
    });
    return button;
  }
  function draw() {
    const chips = [chip('', '전체')];
    for (const [value, label] of Object.entries(categoryLabels)) {
      const n = counts.get(value) || 0;
      if (n || value === current) chips.push(chip(value, label, n));
    }
    bar.replaceChildren(...chips);
  }
  draw();
  return {
    element: bar,
    async load(signal) {
      // 휴지통에 간 항목은 빼고 셈 (원래는 정리 결과 전체를 세서 지워도 숫자가 그대로였음)
      const {data, error} = await client.from('clipboard_item_insights')
        .select('category, clipboard_items!inner(deleted_at)')
        .eq('status', 'done').is('clipboard_items.deleted_at', null).limit(2000).abortSignal(signal);
      if (error) return;
      counts = new Map();
      for (const row of data ?? []) counts.set(row.category, (counts.get(row.category) || 0) + 1);
      draw();
    },
  };
}

// 목록 한 줄의 제목(원문과 다를 때만)
export function rowTitle(insight, content) {
  if (!insight?.title) return null;
  const compact = String(content || '').trim().replace(/\s+/g, ' ');
  return compact === insight.title.trim() ? null : el('span', insight.title, 'clipboard-insight-title');
}
// 목록 한 줄의 표시: 분류·프로젝트·주의 표시를 작은 꼬리표로
export function rowBadges(insight) {
  if (!insight) return [el('span', '정리 대기', 'clipboard-tag clipboard-tag-quiet')];
  const tags = [];
  const label = categoryLabels[insight.category];
  if (label) {
    const tag = el('span', label, 'clipboard-tag clipboard-tag-category');
    tag.dataset.category = insight.category;
    tags.push(tag);
  }
  if (insight.project) tags.push(el('span', insight.project, 'clipboard-tag'));
  if (insight.keep === 'merge') tags.push(el('span', '중복', 'clipboard-tag clipboard-tag-quiet'));
  if (insight.keep === 'discard') tags.push(el('span', '버려도 됨', 'clipboard-tag clipboard-tag-quiet'));
  if (sensitivityLabels[insight.sensitivity]) tags.push(el('span', sensitivityLabels[insight.sensitivity], 'clipboard-tag clipboard-tag-warn'));
  if (insight.needs_context) tags.push(el('span', '맥락 부족', 'clipboard-tag clipboard-tag-quiet'));
  return tags;
}

// 한 줄짜리 복사 버튼: 값은 고정폭, 오른쪽에 복사 아이콘
function copyLine(value, copy, code = true) {
  const button = el('button', null, 'clipboard-insight-copy');
  button.type = 'button';
  button.setAttribute('aria-label', value + ' 복사');
  const text = el('span', value, code ? 'clipboard-insight-copy-value is-code' : 'clipboard-insight-copy-value');
  const mark = el('span', null, 'clipboard-insight-copy-mark');
  mark.setAttribute('aria-hidden', 'true');
  mark.append(copyIcon(), checkIcon());
  button.append(text, mark);
  button.addEventListener('click', () => copy(value, button));
  return button;
}

// 상세 창의 정리 결과 패널
export function renderInsightPanel(container, insight, copy) {
  container.replaceChildren();
  if (!insight) {
    container.append(el('p', '아직 정리 전이에요. 5분 안에 정리돼요.', 'clipboard-ai-label'));
    return;
  }
  const head = el('div', null, 'clipboard-insight-head');
  head.append(...rowBadges(insight));
  head.append(el('span', insight.source === 'rules' ? '규칙으로 정리' : 'AI로 정리', 'clipboard-insight-source'));
  container.append(head, el('h3', insight.title, 'clipboard-insight-heading'));
  if (insight.summary) container.append(el('p', insight.summary, 'clipboard-insight-summary'));
  if (insight.action_text || insight.depends_on) {
    const next = el('dl', null, 'clipboard-insight-next');
    if (insight.action_text) next.append(el('dt', '다음 할 일'), el('dd', insight.action_text));
    if (insight.depends_on) next.append(el('dt', '먼저 할 것'), el('dd', insight.depends_on));
    container.append(next);
  }
  for (const [key, label] of [['commands', '명령어'], ['hosts', '호스트'], ['urls', '링크']]) {
    const values = (insight[key] || []).filter(v => typeof v === 'string' && v && !v.includes('[비밀값 가림]'));
    if (!values.length) continue;
    const group = el('section', null, 'clipboard-insight-group');
    group.append(el('h4', label, 'clipboard-insight-label'), ...values.map(v => copyLine(v, copy)));
    container.append(group);
  }
  if ((insight.people || []).length) {
    const group = el('section', null, 'clipboard-insight-group');
    group.append(el('h4', '사람', 'clipboard-insight-label'), el('p', insight.people.join(', ')));
    container.append(group);
  }
  const notes = [insight.keep === 'merge' ? '같은 내용의 더 최근 항목이 있어요.' : null,
    insight.keep === 'discard' ? '버려도 되는 항목으로 보여요.' : null,
    insight.needs_context ? '맥락이 부족해서 짐작하지 않았어요.' : null,
    insight.sensitivity === 'secret' ? '비밀값은 정리 결과에서 가렸어요.' : null].filter(Boolean);
  if (notes.length) {
    const list = el('ul', null, 'clipboard-insight-notes');
    list.append(...notes.map(n => el('li', n)));
    container.append(list);
  }
  const tags = (insight.tags || []).filter(t => typeof t === 'string');
  if (tags.length) container.append(el('p', tags.map(t => '#' + t).join(' '), 'clipboard-insight-hashtags'));
}

// 키와 값이 섞인 글에서 값만 꺼냄: "네이버메일 앱 비밀번호 abcd" → 값 "abcd"
// 순서: 원문이 제목(키)으로 시작하면 그 뒤 / "키: 값", "키=값" / 라벨 뒤 / 제목에서 라벨 뒤
export function splitKeyValue(content, title = '', label = '') {
  const text = String(content || '').trim();
  const t = String(title || '').trim();
  const rest = (v) => v.replace(/^\s*[:：=]?\s*/, '').trim();
  if (t && text.length > t.length && text.startsWith(t)) {
    const v = rest(text.slice(t.length));
    if (v) return {key:t, value:v};
  }
  if (!text.includes('\n')) {
    const m = /^(.{1,60}?)\s*[:：=]\s*(?!\/\/)(\S.*)$/.exec(text);
    if (m) return {key:m[1].trim(), value:m[2].trim()};
  }
  if (label) {
    const i = text.lastIndexOf(label);
    if (i >= 0) {
      const v = rest(text.slice(i + label.length));
      if (v) return {key:text.slice(0, i + label.length).trim(), value:v};
    }
  }
  if (t && label && t.startsWith(label + ' ')) return {key:label, value:t.slice(label.length + 1).trim()};
  return {key:t || label || '', value:text};
}
// 비밀번호처럼 보이는 값은 화면에 가려서 보여 주고, 누르면 실제 값을 복사
export const secretLike = /(비밀번호|비번|패스워드|암호|password|passwd|\bpin\b|인증번호|otp)/i;

// 자주 쓰는 값 줄: 라벨마다 가장 최근 값 하나. 누르면 값만 복사
export function createValueStrip(client, copy) {
  const strip = el('section', null, 'clipboard-values');
  strip.setAttribute('aria-label', '자주 쓰는 값');
  strip.hidden = true;
  const heading = el('h3', '자주 쓰는 값', 'clipboard-values-heading');
  const row = el('div', null, 'clipboard-values-row');
  strip.append(heading, row);
  async function load(signal) {
    // 휴지통에 간 값은 띄우지 않음
    const {data, error} = await client.from('clipboard_item_insights')
      .select('clipboard_item_id,title,tags,dedupe_key,sensitivity,updated_at,clipboard_items!inner(deleted_at,content)')
      .eq('status', 'done').eq('category', 'personal_value').neq('sensitivity', 'secret').is('clipboard_items.deleted_at', null)
      .order('updated_at', {ascending:false}).limit(50).abortSignal(signal);
    if (error) { strip.hidden = true; return; }
    const seen = new Set();
    const chips = [];
    for (const item of data ?? []) {
      const key = item.dedupe_key || item.title;
      if (seen.has(key)) continue;
      seen.add(key);
      const label = (item.tags || [])[0];
      // 복사할 값은 제목이 아니라 원문에서 꺼냄 (제목엔 키만 있을 수 있음)
      const parts = splitKeyValue(item.clipboard_items?.content ?? item.title, item.title, label);
      const value = parts.value;
      const name = parts.key || label || '';
      const hidden = secretLike.test(name + ' ' + (label || ''));
      const chip = el('button', null, 'clipboard-value');
      chip.type = 'button';
      chip.setAttribute('aria-label', name + (hidden ? ' 값 복사' : ' ' + value + ' 복사'));
      if (name) chip.append(el('span', name, 'clipboard-value-label'));
      const mark = el('span', null, 'clipboard-insight-copy-mark');
      mark.setAttribute('aria-hidden', 'true');
      mark.append(copyIcon(), checkIcon());
      chip.append(el('span', hidden ? '●●●●●●' : value, 'clipboard-value-text'), mark);
      chip.addEventListener('click', () => copy(value, chip));
      chips.push(chip);
    }
    row.replaceChildren(...chips);
    strip.hidden = !chips.length;
  }
  return {element:strip, load};
}
