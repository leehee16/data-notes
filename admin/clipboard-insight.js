// 클립보드 정리 결과(clipboard_item_insights) 읽기와 그리기.
// 정리는 홈서버 n8n "클립보드 AI 정리 v2"가 5분마다 모든 항목에 대해 함. 보관함과는 상관없음.

export const insightColumns = 'clipboard_item_id,status,source,category,title,summary,project,commands,hosts,urls,people,tags,' +
  'action_text,depends_on,sensitivity,dedupe_key,keep,needs_context,confidence,updated_at';

export const categoryLabels = {
  command:'명령어', access_info:'접속 정보', link:'링크', idea:'아이디어', todo:'할 일',
  personal_value:'자주 쓰는 값', note:'메모', reference:'참고', person:'사람', test:'잡음',
};
const sensitivityLabels = {internal_address:'내부 주소', secret:'비밀값 가림'};

function el(tag, text, className) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (className) node.className = className;
  return node;
}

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

export function createCategoryFilter(onChange) {
  const select = el('select', null, 'control clipboard-category');
  select.setAttribute('aria-label', '분류로 거르기');
  select.append(new Option('모든 분류', ''));
  for (const [value, label] of Object.entries(categoryLabels)) select.append(new Option(label, value));
  select.addEventListener('change', () => onChange(select.value));
  return select;
}

// 목록 한 줄: 제목 + 분류·프로젝트·표시
export function rowTitle(insight, content) {
  if (!insight?.title) return null;
  const compact = String(content || '').trim().replace(/\s+/g, ' ');
  return compact === insight.title.trim() ? null : el('span', insight.title, 'clipboard-insight-title');
}
export function rowBadges(insight) {
  if (!insight) return [el('span', '정리 대기', 'clipboard-source')];
  const parts = [categoryLabels[insight.category] || insight.category, insight.project,
    insight.keep === 'merge' ? '중복' : insight.keep === 'discard' ? '버려도 됨' : null,
    sensitivityLabels[insight.sensitivity], insight.needs_context ? '맥락 부족' : null].filter(Boolean);
  return [el('span', parts.join(' · '), 'clipboard-source clipboard-insight-badges')];
}

function copyLine(value, copy) {
  const button = el('button', value, 'button clipboard-insight-copy');
  button.type = 'button';
  button.title = '복사';
  button.addEventListener('click', () => copy(value, button));
  return button;
}

// 상세 창의 정리 결과 패널
export function renderInsightPanel(container, insight, copy) {
  container.replaceChildren();
  if (!insight) {
    container.append(el('p', '아직 정리 전이에요. 5분 안에 정리됩니다.', 'clipboard-ai-label'));
    return;
  }
  const head = [categoryLabels[insight.category], insight.project,
    insight.source === 'rules' ? '규칙' : 'AI'].filter(Boolean).join(' · ');
  container.append(el('p', head, 'clipboard-ai-label'), el('h3', insight.title));
  if (insight.summary) container.append(el('p', insight.summary));
  if (insight.action_text) container.append(el('p', '다음 할 일: ' + insight.action_text));
  if (insight.depends_on) container.append(el('p', '먼저 할 것: ' + insight.depends_on));
  for (const [key, label] of [['commands', '명령어'], ['hosts', '호스트'], ['urls', '링크']]) {
    const values = (insight[key] || []).filter(v => typeof v === 'string' && v && !v.includes('[비밀값 가림]'));
    if (!values.length) continue;
    const group = el('div', null, 'clipboard-insight-group');
    group.append(el('p', label, 'clipboard-ai-label'), ...values.map(v => copyLine(v, copy)));
    container.append(group);
  }
  if ((insight.people || []).length) container.append(el('p', '사람: ' + insight.people.join(', ')));
  const flags = [insight.keep === 'merge' ? '같은 내용의 더 최근 항목이 있어요' : null,
    insight.keep === 'discard' ? '버려도 되는 항목으로 보여요' : null,
    insight.needs_context ? '맥락이 부족해 짐작하지 않았어요' : null,
    insight.sensitivity === 'secret' ? '비밀값은 정리 결과에서 가렸어요' : null].filter(Boolean);
  for (const flag of flags) container.append(el('p', flag, 'clipboard-ai-label'));
  const tags = (insight.tags || []).filter(t => typeof t === 'string');
  if (tags.length) container.append(el('p', tags.map(t => '#' + t).join(' '), 'clipboard-ai-label'));
}

// 자주 쓰는 값 줄: 라벨마다 가장 최근 값 하나. 누르면 값만 복사
export function createValueStrip(client, copy) {
  const strip = el('div', null, 'clipboard-values');
  strip.setAttribute('role', 'group');
  strip.setAttribute('aria-label', '자주 쓰는 값');
  strip.hidden = true;
  async function load(signal) {
    const {data, error} = await client.from('clipboard_item_insights').select('clipboard_item_id,title,tags,dedupe_key,sensitivity,updated_at')
      .eq('status', 'done').eq('category', 'personal_value').neq('sensitivity', 'secret')
      .order('updated_at', {ascending:false}).limit(50).abortSignal(signal);
    if (error) { strip.hidden = true; return; }
    const seen = new Set();
    const chips = [];
    for (const row of data ?? []) {
      const key = row.dedupe_key || row.title;
      if (seen.has(key)) continue;
      seen.add(key);
      const label = (row.tags || [])[0];
      const value = label && row.title.startsWith(label + ' ') ? row.title.slice(label.length + 1) : row.title;
      const chip = el('button', row.title, 'button clipboard-value');
      chip.type = 'button';
      chip.title = value + ' 복사';
      chip.addEventListener('click', () => copy(value, chip));
      chips.push(chip);
    }
    strip.replaceChildren(...chips);
    strip.hidden = !chips.length;
  }
  return {element:strip, load};
}
