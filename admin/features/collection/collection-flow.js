// 데이터 수집 흐름 그래프: 원천 → 작업 → 표를 선으로 잇고, 관제 목록과 같은 상태로 칠한다.
// 연결 관계는 DB 어디에도 없어 여기에 적는다. key가 있는 노드는 관제 목록 줄(row.key)의 상태를 쓴다.
import { stateNames } from './collection-sources.js';

// kind: source(바깥 원천) | job(작업) | table(표·보관함)
export const flowNodes = [
  {id:'naver-mailbox', name:'네이버 메일함', kind:'source'},
  {id:'naver-ingest', name:'네이버 메일 수집', kind:'job', key:'dw-job:naver-mail-ingest'},
  {id:'naver-files', name:'네이버 메일 원본', kind:'table', key:'dw-table:naver_mail_files'},
  {id:'gmail', name:'Gmail', kind:'source'},
  {id:'gmail-triage', name:'Gmail 분류 루틴', kind:'job'},
  {id:'mail-triage', name:'Gmail 분류 기록', kind:'table', key:'dw-table:mail_triage'},
  {id:'mail-to-orders', name:'메일 → 주문·결제 표', kind:'job', key:'dw-job:mail-to-orders'},
  {id:'orders', name:'주문 표', kind:'table', key:'dw-table:orders'},
  {id:'home-assistant', name:'Home Assistant', kind:'source'},
  {id:'ha-export', name:'HA 기록 보관', kind:'job', key:'pipeline:home-systemd:ha-export'},
  {id:'bronze', name:'원본 보관함', kind:'table'},
  {id:'quota-n8n', name:'AI 사용량 수집', kind:'job'},
  {id:'quota-openai', name:'AI 사용량 · OpenAI', kind:'table', key:'model:openai'},
  {id:'quota-claude', name:'AI 사용량 · Claude', kind:'table', key:'model:anthropic'},
  {id:'parcel-api', name:'택배 조회 서비스', kind:'source'},
  {id:'parcel-worker', name:'택배 조회', kind:'job', key:'apps-job:parcel-worker'},
  {id:'parcels', name:'택배 조회 표', kind:'table'},
  {id:'parcel-purge', name:'택배 휴지통 비우기', kind:'job', key:'apps-job:parcel-trash-purge'},
  {id:'clipboard', name:'클립보드', kind:'source'},
  {id:'clipboard-items', name:'클립보드 항목', kind:'table'},
  {id:'clipboard-ai', name:'클립보드 AI 정리', kind:'job'},
  {id:'clipboard-insights', name:'클립보드 AI 결과', kind:'table'},
  {id:'clipboard-housekeeping', name:'클립보드 정리', kind:'job', key:'apps-job:clipboard-housekeeping'},
  {id:'iphone', name:'아이폰', kind:'source'},
  {id:'iphone-notifications', name:'아이폰 알림', kind:'table', key:'apps-table:iphone_notification_events'},
];

export const flowEdges = [
  ['naver-mailbox', 'naver-ingest'], ['naver-ingest', 'naver-files'], ['naver-ingest', 'bronze'], ['naver-ingest', 'orders'],
  ['gmail', 'gmail-triage'], ['gmail-triage', 'mail-triage'], ['mail-triage', 'mail-to-orders'], ['mail-to-orders', 'orders'],
  ['home-assistant', 'ha-export'], ['ha-export', 'bronze'],
  ['quota-n8n', 'quota-openai'], ['quota-n8n', 'quota-claude'],
  ['parcel-api', 'parcel-worker'], ['parcel-worker', 'parcels'], ['parcel-purge', 'parcels'],
  ['clipboard', 'clipboard-items'], ['clipboard-items', 'clipboard-ai'], ['clipboard-ai', 'clipboard-insights'],
  ['clipboard-housekeeping', 'clipboard-items'],
  ['iphone', 'iphone-notifications'],
];

const W = 148, H = 46, COL = 40, ROW = 22, PAD = 14;

// 앞선 노드가 많을수록 오른쪽 열로(가장 긴 경로 기준). 행은 노드를 적은 순서대로 채운다.
export function layoutFlow(nodes = flowNodes, edges = flowEdges) {
  const incoming = new Map(nodes.map(n => [n.id, []]));
  for (const [from, to] of edges) incoming.get(to)?.push(from);
  const rank = new Map();
  const rankOf = (id, seen = new Set()) => {
    if (rank.has(id)) return rank.get(id);
    if (seen.has(id)) return 0;
    seen.add(id);
    const r = Math.max(-1, ...incoming.get(id).map(p => rankOf(p, seen))) + 1;
    rank.set(id, r);
    return r;
  };
  for (const n of nodes) rankOf(n.id);
  // 선으로 이어진 묶음마다 띠를 하나씩 쓴다.
  const group = new Map(nodes.map(n => [n.id, n.id]));
  const find = id => group.get(id) === id ? id : find(group.get(id));
  for (const [a, b] of edges) group.set(find(a), find(b));
  const bands = [];
  for (const n of nodes) {
    const root = find(n.id);
    let band = bands.find(b => b.root === root);
    if (!band) bands.push(band = {root, ids:[]});
    band.ids.push(n.id);
  }
  const pos = new Map();
  let y = PAD;
  for (const band of bands) {
    const rows = new Map();
    for (const id of band.ids) {
      const r = rank.get(id), row = rows.get(r) ?? 0;
      rows.set(r, row + 1);
      pos.set(id, {x:PAD + r * (W + COL), y:y + row * (H + ROW)});
    }
    y += Math.max(...rows.values()) * (H + ROW) + ROW;
  }
  const columns = Math.max(...rank.values()) + 1;
  return {pos, width:PAD * 2 + columns * W + (columns - 1) * COL, height:y - ROW + PAD};
}

// 바로 옆 열이면 곡선 하나. 열을 건너뛰면 상자 사이 빈 줄(통로)로 돌아가서 다른 상자를 가로지르지 않는다.
export function edgePath(a, b) {
  const x1 = a.x + W, y1 = a.y + H / 2, x2 = b.x - 4, y2 = b.y + H / 2, half = COL / 2;
  if (b.x - a.x <= W + COL) {
    const mid = (x1 + x2) / 2;
    return `M${x1} ${y1} C${mid} ${y1} ${mid} ${y2} ${x2} ${y2}`;
  }
  const lane = (a.y > b.y ? a.y : b.y > a.y ? b.y : a.y) - ROW / 2;
  return `M${x1} ${y1} C${x1 + half} ${y1} ${x1 + half} ${lane} ${x1 + COL} ${lane}`
    + ` L${b.x - COL} ${lane} C${b.x - half} ${lane} ${b.x - half} ${y2} ${x2} ${y2}`;
}

const ns = 'http://www.w3.org/2000/svg';
function svg(tag, attrs = {}, text) {
  const node = document.createElementNS(ns, tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  if (text !== undefined) node.textContent = text;
  return node;
}

// 노드 아래 줄에 쓸 말과 색 이름. 관제 줄이 없는 노드는 상태를 말하지 않는다.
export function flowNodeState(node, rowsByKey, busy = false) {
  if (node.kind === 'source') return {state:'source', label:'바깥 원천'};
  if (!node.key) return {state:'none', label:'관제 없음'};
  const row = rowsByKey.get(node.key);
  const state = row?.state ?? (busy ? 'loading' : 'unknown');
  return {state, label:stateNames[state] ?? stateNames.unknown};
}

export function createCollectionFlow() {
  const element = document.createElement('div');
  element.className = 'collection-flow';
  const {pos, width, height} = layoutFlow();
  const root = svg('svg', {viewBox:`0 0 ${width} ${height}`, width, height, role:'img', 'aria-label':'데이터 수집 흐름'});
  const lines = svg('g', {class:'collection-flow-edges'});
  for (const [from, to] of flowEdges) {
    const a = pos.get(from), b = pos.get(to);
    lines.append(svg('path', {d:edgePath(a, b), 'marker-end':'url(#collection-flow-arrow)'}));
  }
  const defs = svg('defs');
  const marker = svg('marker', {id:'collection-flow-arrow', viewBox:'0 0 8 8', refX:'4', refY:'4', markerWidth:'7', markerHeight:'7', orient:'auto'});
  marker.append(svg('path', {d:'M0 0 L8 4 L0 8 z'}));
  defs.append(marker);
  const boxes = new Map();
  const nodes = svg('g');
  for (const node of flowNodes) {
    const p = pos.get(node.id);
    const g = svg('g', {class:'collection-flow-node', 'data-kind':node.kind, transform:`translate(${p.x} ${p.y})`});
    const title = svg('title');
    const state = svg('text', {x:10, y:34, class:'collection-flow-state'});
    g.append(title, svg('rect', {width:W, height:H, rx:8}), svg('text', {x:10, y:18, class:'collection-flow-name'}, node.name), state);
    nodes.append(g);
    boxes.set(node.id, {g, title, state});
  }
  root.append(defs, lines, nodes);
  element.append(root);

  function render(rows, busy = false) {
    const rowsByKey = new Map(rows.map(row => [row.key, row]));
    for (const node of flowNodes) {
      const {state, label} = flowNodeState(node, rowsByKey, busy);
      const box = boxes.get(node.id);
      box.g.dataset.state = state;
      if (box.state.textContent !== label) box.state.textContent = label;
      box.title.textContent = node.name + ' · ' + label;
    }
  }
  return {element, render};
}
