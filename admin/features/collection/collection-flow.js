// 데이터 수집 흐름: 원천 → fact 정제(hojin-dw) → 활용(hojin-apps).
// 상자와 화살표는 hojin-apps의 pipeline_flow_nodes / pipeline_flow_edges 표에서 읽는다.
// 상태는 상자가 아니라 화살표에 칠한다. 화살표의 monitor_keys가 가리키는 관제 줄(row.key)의 상태를 쓴다.
import { stateNames } from './collection-sources.js';

export const flowStages = ['원천', 'fact 정제 · hojin-dw', '활용 · hojin-apps'];

const W = 160, H = 44, GAP = 260, ROW = 64, PAD = 12, HEAD = 26;
const worst = ['failed', 'stale', 'missing', 'delayed', 'unknown', 'loading', 'running', 'canceled', 'waiting', 'recorded', 'inactive', 'ok', 'fresh'];

// 표의 줄을 화면에서 쓰는 모양으로. 없는 상자를 가리키는 화살표는 버린다.
export function flowFromRows(nodeRows = [], edgeRows = []) {
  const nodes = nodeRows.map(r => ({id:String(r.node_id), name:String(r.name), detail:r.detail ?? '', stage:Number(r.stage), row:Number(r.row_pos)}));
  const ids = new Set(nodes.map(n => n.id));
  const edges = edgeRows.filter(r => ids.has(r.from_node) && ids.has(r.to_node))
    .map(r => ({from:r.from_node, to:r.to_node, runner:String(r.runner), name:String(r.name), keys:Array.isArray(r.monitor_keys) ? r.monitor_keys : []}));
  return {nodes, edges};
}

export async function readFlow(client, signal) {
  const [nodes, edges] = await Promise.all([
    client.from('pipeline_flow_nodes').select('node_id,name,detail,stage,row_pos').order('stage').order('row_pos').abortSignal(signal),
    client.from('pipeline_flow_edges').select('from_node,to_node,runner,name,monitor_keys').order('from_node').order('to_node').abortSignal(signal),
  ]);
  if (nodes.error) throw nodes.error;
  if (edges.error) throw edges.error;
  return flowFromRows(nodes.data ?? [], edges.data ?? []);
}

export function nodePos(node) {
  return {x:PAD + node.stage * (W + GAP), y:PAD + HEAD + node.row * ROW};
}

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

// 한글은 글자 크기만큼, 그 밖의 글자는 0.6배로 어림한다(알약 폭 계산용).
export function textWidth(text, size) {
  let w = 0;
  for (const ch of text) w += ch.codePointAt(0) > 0x2e80 ? size : size * 0.6;
  return Math.ceil(w);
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
  let lines = [];
  let lastRows = [], lastBusy = true;

  // 표에서 읽은 상자·화살표로 그림을 새로 만든다.
  function setFlow({nodes, edges}) {
    lines = [];
    if (!nodes.length) { element.replaceChildren(); return; }
    const width = PAD * 2 + flowStages.length * W + (flowStages.length - 1) * GAP;
    const height = PAD * 2 + HEAD + Math.max(...nodes.map(n => n.row)) * ROW + H;
    const root = svg('svg', {viewBox:`0 0 ${width} ${height}`, width, height, role:'img', 'aria-label':'데이터 수집 흐름: 원천, fact 정제, 활용'});
    const defs = svg('defs');
    for (const tone of ['good', 'warn', 'bad', 'none']) {
      const marker = svg('marker', {id:'collection-flow-arrow-' + tone, viewBox:'0 0 10 10', refX:'9', refY:'5', markerWidth:'4', markerHeight:'4', orient:'auto', class:'collection-flow-head', 'data-tone':tone});
      marker.append(svg('path', {d:'M0 0 L10 5 L0 10 z'}));
      defs.append(marker);
    }
    const heads = svg('g', {class:'collection-flow-stages'});
    flowStages.forEach((name, i) => heads.append(svg('text', {x:PAD + i * (W + GAP), y:PAD + 12}, name)));
    const byId = new Map(nodes.map(n => [n.id, n]));
    const edgeGroup = svg('g');
    const named = new Set();
    for (const edge of edges) {
      const a = nodePos(byId.get(edge.from)), b = nodePos(byId.get(edge.to));
      const x1 = a.x + W, y1 = a.y + H / 2, x2 = b.x - 2, y2 = b.y + H / 2;
      // 이름을 쓸 수 있게 앞쪽은 곧게 가고, 받는 상자 앞 80px 안에서만 꺾는다.
      const turn = x2 - 80, mid = x2 - 40;
      const g = svg('g', {class:'collection-flow-edge'});
      const title = svg('title');
      const path = svg('path', {d:`M${x1} ${y1} L${turn} ${y1} C${mid} ${y1} ${mid} ${y2} ${x2 - 10} ${y2} L${x2} ${y2}`});
      g.append(title, path);
      // 같은 상자에서 같은 주체·이름으로 나가는 화살표는 이름을 한 번만 쓴다.
      const once = edge.from + '\u0000' + edge.runner + '\u0000' + edge.name;
      if (!named.has(once)) {
        named.add(once);
        const pill = textWidth(edge.runner, 11) + 14;
        g.append(svg('rect', {x:x1 + 10, y:y1 - 24, width:pill, height:18, rx:9, class:'collection-flow-runner'}),
          svg('text', {x:x1 + 17, y:y1 - 11, class:'collection-flow-runner-text'}, edge.runner),
          svg('text', {x:x1 + 18 + pill, y:y1 - 11, class:'collection-flow-edge-name'}, edge.name));
      }
      edgeGroup.append(g);
      lines.push({edge, g, title, path});
    }
    const nodeGroup = svg('g');
    for (const node of nodes) {
      const p = nodePos(node);
      const g = svg('g', {class:'collection-flow-node', transform:`translate(${p.x} ${p.y})`});
      g.append(svg('rect', {width:W, height:H, rx:8}), svg('text', {x:10, y:18, class:'collection-flow-name'}, node.name),
        svg('text', {x:10, y:34, class:'collection-flow-detail'}, node.detail));
      nodeGroup.append(g);
    }
    root.append(defs, heads, edgeGroup, nodeGroup);
    element.replaceChildren(root);
    render(lastRows, lastBusy);
  }

  function render(rows, busy = false) {
    lastRows = rows;
    lastBusy = busy;
    const rowsByKey = new Map(rows.map(row => [row.key, row]));
    for (const line of lines) {
      const {tone, label} = edgeState(line.edge, rowsByKey, busy);
      line.g.dataset.tone = tone;
      line.path.setAttribute('marker-end', `url(#collection-flow-arrow-${tone})`);
      // 상태는 색으로만 보인다. 글자는 마우스를 올렸을 때의 설명에만 둔다.
      line.title.textContent = line.edge.runner + ' · ' + line.edge.name + ' · ' + label;
    }
  }
  return {element, setFlow, render};
}
