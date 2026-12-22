// 데이터 수집 흐름: 원천 → fact 정제(hojin-dw) → 활용(hojin-apps).
// 상태는 상자가 아니라 화살표에 칠한다. 화살표마다 그 구간을 옮기는 작업의 관제 줄(row.key)을 적는다.
// 연결 관계는 DB 어디에도 없어 여기에 적는다.
import { stateNames } from './collection-sources.js';

export const flowStages = ['원천', 'fact 정제 · hojin-dw', '활용 · hojin-apps'];

// stage: 열, row: 행(0.5 단위로 두 줄 사이에 둘 수 있다), detail: 실제 위치
export const flowNodes = [
  {id:'gmail', name:'Gmail', detail:'메일함', stage:0, row:0},
  {id:'naver-mailbox', name:'네이버 메일함', detail:'IMAP', stage:0, row:1},
  {id:'home-assistant', name:'Home Assistant', detail:'홈서버', stage:0, row:2},
  {id:'parcel-api', name:'택배 조회 서비스', detail:'택배넷 API', stage:0, row:3},
  {id:'clipboard', name:'클립보드', detail:'복사한 내용', stage:0, row:4},
  {id:'iphone', name:'아이폰', detail:'알림', stage:0, row:5},
  {id:'model-api', name:'OpenAI · Claude', detail:'사용량', stage:0, row:6},
  {id:'orders', name:'주문·결제 fact', detail:'timeline_silver', stage:1, row:0.5},
  {id:'bronze', name:'원본 보관함', detail:'bronze-archive', stage:1, row:2},
  {id:'items', name:'물건', detail:'items', stage:2, row:0.5},
  {id:'parcels', name:'택배 조회 결과', detail:'parcel_lookups', stage:2, row:3},
  {id:'clipboard-items', name:'클립보드 항목·AI 결과', detail:'clipboard_items', stage:2, row:4},
  {id:'iphone-notifications', name:'아이폰 알림', detail:'iphone_notification_events', stage:2, row:5},
  {id:'quota', name:'AI 사용량 기록', detail:'model_quota_history', stage:2, row:6},
];

// keys: 이 구간의 상태를 정하는 관제 줄. 여러 개면 가장 나쁜 상태를 쓴다. 없으면 관제 없음.
// label:false인 화살표는 같은 작업의 이름을 다른 화살표가 이미 보여 준다.
export const flowEdges = [
  {from:'gmail', to:'orders', name:'Gmail 분류 → 주문 변환', keys:['dw-table:mail_triage', 'dw-job:mail-to-orders']},
  {from:'naver-mailbox', to:'orders', name:'네이버 메일 수집', keys:['dw-job:naver-mail-ingest']},
  {from:'naver-mailbox', to:'bronze', name:'네이버 메일 수집', keys:['dw-job:naver-mail-ingest'], label:false},
  {from:'home-assistant', to:'bronze', name:'HA 기록 보관', keys:['pipeline:home-systemd:ha-export']},
  {from:'orders', to:'items', name:'물건 화면 열 때 가져오기', keys:[]},
  {from:'parcel-api', to:'parcels', name:'택배 조회', keys:['apps-job:parcel-worker']},
  {from:'clipboard', to:'clipboard-items', name:'클립보드 저장 · AI 정리', keys:[]},
  {from:'iphone', to:'iphone-notifications', name:'알림 받기', keys:['apps-table:iphone_notification_events']},
  {from:'model-api', to:'quota', name:'n8n 사용량 수집', keys:['model:openai', 'model:anthropic']},
];

const W = 160, H = 44, GAP = 260, ROW = 64, PAD = 12, HEAD = 26;
const worst = ['failed', 'stale', 'missing', 'delayed', 'unknown', 'loading', 'running', 'canceled', 'waiting', 'recorded', 'inactive', 'ok', 'fresh'];

export function nodePos(node) {
  return {x:PAD + node.stage * (W + GAP), y:PAD + HEAD + node.row * ROW};
}
export const flowSize = {
  width:PAD * 2 + flowStages.length * W + (flowStages.length - 1) * GAP,
  height:PAD * 2 + HEAD + Math.max(...flowNodes.map(n => n.row)) * ROW + H,
};

// 화살표 상태: 관제 줄 중 가장 나쁜 것. tone은 색 이름(good/warn/bad/none).
export function edgeState(edge, rowsByKey, busy = false) {
  if (!edge.keys.length) return {state:'none', tone:'none', label:'관제 없음'};
  const states = edge.keys.map(key => rowsByKey.get(key)?.state ?? (busy ? 'loading' : 'unknown'));
  const state = states.sort((a, b) => worst.indexOf(a) - worst.indexOf(b))[0];
  const tone = state === 'fresh' || state === 'ok' ? 'good'
    : state === 'failed' ? 'bad'
    : state === 'delayed' || state === 'stale' || state === 'missing' ? 'warn' : 'none';
  return {state, tone, label:stateNames[state] ?? stateNames.unknown};
}

const ns = 'http://www.w3.org/2000/svg';
function svg(tag, attrs = {}, text) {
  const node = document.createElementNS(ns, tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  if (text !== undefined) node.textContent = text;
  return node;
}

export function createCollectionFlow() {
  const element = document.createElement('div');
  element.className = 'collection-flow';
  const {width, height} = flowSize;
  const root = svg('svg', {viewBox:`0 0 ${width} ${height}`, width, height, role:'img', 'aria-label':'데이터 수집 흐름: 원천, fact 정제, 활용'});
  const defs = svg('defs');
  for (const tone of ['good', 'warn', 'bad', 'none']) {
    const marker = svg('marker', {id:'collection-flow-arrow-' + tone, viewBox:'0 0 10 10', refX:'9', refY:'5', markerWidth:'4', markerHeight:'4', orient:'auto', class:'collection-flow-head', 'data-tone':tone});
    marker.append(svg('path', {d:'M0 0 L10 5 L0 10 z'}));
    defs.append(marker);
  }
  const heads = svg('g', {class:'collection-flow-stages'});
  flowStages.forEach((name, i) => heads.append(svg('text', {x:PAD + i * (W + GAP), y:PAD + 12}, name)));
  const byId = new Map(flowNodes.map(n => [n.id, n]));
  const edges = svg('g');
  const lines = [];
  for (const edge of flowEdges) {
    const a = nodePos(byId.get(edge.from)), b = nodePos(byId.get(edge.to));
    const x1 = a.x + W, y1 = a.y + H / 2, x2 = b.x - 2, y2 = b.y + H / 2;
    // 이름을 쓸 수 있게 앞쪽은 곧게 가고, 받는 상자 앞 80px 안에서만 꺾는다.
    const turn = x2 - 80, mid = x2 - 40;
    const g = svg('g', {class:'collection-flow-edge'});
    const title = svg('title');
    const path = svg('path', {d:`M${x1} ${y1} L${turn} ${y1} C${mid} ${y1} ${mid} ${y2} ${x2 - 10} ${y2} L${x2} ${y2}`});
    const label = edge.label === false ? null : svg('text', {x:x1 + 10, y:y1 - 7});
    g.append(title, path);
    if (label) g.append(label);
    edges.append(g);
    lines.push({edge, g, title, path, label});
  }
  const nodes = svg('g');
  for (const node of flowNodes) {
    const p = nodePos(node);
    const g = svg('g', {class:'collection-flow-node', transform:`translate(${p.x} ${p.y})`});
    g.append(svg('rect', {width:W, height:H, rx:8}), svg('text', {x:10, y:18, class:'collection-flow-name'}, node.name),
      svg('text', {x:10, y:34, class:'collection-flow-detail'}, node.detail));
    nodes.append(g);
  }
  root.append(defs, heads, edges, nodes);
  element.append(root);

  function render(rows, busy = false) {
    const rowsByKey = new Map(rows.map(row => [row.key, row]));
    for (const line of lines) {
      const {tone, label} = edgeState(line.edge, rowsByKey, busy);
      line.g.dataset.tone = tone;
      line.path.setAttribute('marker-end', `url(#collection-flow-arrow-${tone})`);
      const text = line.edge.name + ' · ' + label;
      if (line.label && line.label.textContent !== text) line.label.textContent = text;
      line.title.textContent = text;
    }
  }
  return {element, render};
}
