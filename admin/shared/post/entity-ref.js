// 엔티티 참조: 본문의 ((ref:번호))를 읽고, 그 엔티티를 쓴 문장만 잘라 낸다.
// 코드 상자·인라인 코드·이스케이프 안의 글자는 DB의 blog.entity_mentions처럼 세지 않는다.
// 화면 없이 셈만 한다(Node 테스트로 확인).
import { unlinked } from './post-link.js';

const NUMBER = '[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}';
export const entityRefPattern = (flags = '') => new RegExp(`\\(\\(ref:(${NUMBER})\\)\\)`, flags);
export const entityRef = id => `((ref:${id}))`;

// 엔티티 유형은 DB에 영어 값으로 둔다(#303). 화면에는 한국어로 쓴다.
export const entityKindNames = {service:'서비스', person:'사람', technology:'기술', place:'장소'};
export const entityKindName = kind => entityKindNames[kind] ?? kind ?? '';

// 줄마다 바꿔도 길이는 그대로다. 잘라 낸 자리가 원문 위치와 같아야 한다.
const hideRange = (text, from, to) => text.slice(0, from) + 'x'.repeat(Math.max(0, to - from)) + text.slice(to);

// 코드 상자 밖의 줄만 차례로. lineStart는 원문에서 그 줄이 시작하는 자리.
function* proseLines(content) {
  let start = 0, fence = null;
  for (const raw of content.split('\n')) {
    const line = raw.endsWith('\r') ? raw.slice(0, -1) : raw;
    const lineStart = start;
    start += raw.length + 1;
    const bare = line.replace(/^( {0,3}> ?)+/, '');
    if (fence) {
      const close = /^ {0,3}(`+|~+)[ \t]*$/.exec(bare);
      if (close && close[1][0] === fence[0] && close[1].length >= fence.length) fence = null;
      continue;
    }
    const open = /^ {0,3}(`{3,}|~{3,})/.exec(bare);
    if (open) { fence = open[1]; continue; }
    if (!line.trim()) continue;
    if (/^( {4}|\t)/.test(line)) continue; // 들여쓴 코드
    if (/^\s{0,3}\[[^\]]+\]:\s*\S+/.test(line)) continue; // 링크 주소만 적은 줄
    yield {line, lineStart};
  }
}

// 한 줄에서 코드·이스케이프·주소 부분을 x로 채운다. 남은 글자 위치는 원문과 같다.
// 인라인 코드 안의 구두점으로 문장을 자르지 않게, 링크 주소의 마침표도 자르지 않게 한다.
function maskInline(line) {
  let out = line;
  const ranges = [];
  for (const found of out.matchAll(/\\./g)) ranges.push([found.index, found.index + found[0].length]);
  for (const found of out.matchAll(/(?<!`)(`+)(?!`).*?(?<!`)\1(?!`)/g)) ranges.push([found.index, found.index + found[0].length]);
  for (const found of out.matchAll(/\]\([^)]*\)/g)) ranges.push([found.index, found.index + found[0].length]);
  for (const found of out.matchAll(/<https?:\/\/[^>\s]+>/g)) ranges.push([found.index, found.index + found[0].length]);
  for (const found of out.matchAll(/https?:\/\/[^\s<>()\]]+/g)) ranges.push([found.index, found.index + found[0].length]);
  ranges.sort((a, b) => a[0] - b[0]);
  for (const [from, to] of ranges) out = hideRange(out, from, to);
  return out;
}

// 목록 번호 '1.'이나 제목·인용 표시가 문장 끝처럼 보이지 않게 숨긴다.
function blankMarkers(line) {
  return line.replace(/^(\s*)(?:#{1,6}\s+|[-*+]\s+|\d{1,9}[.)]\s+|(?:>\s?)+)/, mark => mark.replace(/[^\s]/g, 'x'));
}

const ABBREVIATIONS = new Set(['e.g', 'i.e', 'etc', 'vs', 'mr', 'mrs', 'ms', 'dr', 'prof', 'jr', 'sr', 'st', 'no', 'fig', 'al', 'inc', 'ltd', 'co', 'u.s', 'u.k']);

// 한 줄을 문장 끝(마침표·물음표·느낌표·한자/전각 구두점·말줄임표) 뒤 빈칸에서 나눈다.
// 3.14 같은 소수, e.g. 같은 약어, 주소의 마침표는 자르지 않는다.
function sentenceSpans(line) {
  const edges = [];
  for (const found of line.matchAll(/[.!?。？！…]+["'”’»)\]]*(?=\s|$)/g)) {
    const end = found.index + found[0].length;
    if (end >= line.length) continue;
    const word = /([\p{L}.]+)\.$/u.exec(line.slice(0, found.index + 1))?.[1]?.toLowerCase() ?? '';
    if (word && (ABBREVIATIONS.has(word) || /^[a-z]$/i.test(word))) continue;
    edges.push(end);
  }
  edges.push(line.length);
  const spans = [];
  let from = 0;
  for (const edge of edges) {
    if (edge <= from) continue;
    spans.push([from, edge]);
    from = edge;
  }
  return spans;
}

const trim = (text, from, to) => {
  while (from < to && /\s/.test(text[from])) from++;
  while (to > from && /\s/.test(text[to - 1])) to--;
  return [from, to];
};

// 글에 쓴 엔티티 번호들(처음 나온 차례). 코드 안의 것은 뺀다.
export function entityIdsIn(content) {
  const ids = new Set();
  const pattern = entityRefPattern('g');
  for (const {line} of proseLines(content)) {
    const masked = maskInline(line);
    for (const found of masked.matchAll(pattern)) ids.add(found[1]);
  }
  return [...ids];
}

// 한 문단에서 entityId가 나온 문장들. {start, end, text}, start/end는 문단 원문에서 문장의 자리.
// 한 문장에 같은 엔티티가 두 번 나와도 한 번만. 서로 다른 자리의 두 문장은 글자가 같아도 각각 남긴다.
export function entitySentences(content, entityId, {nameOf = () => ''} = {}) {
  const sentences = [];
  const pattern = entityRefPattern('g');
  for (const {line, lineStart} of proseLines(content)) {
    const masked = blankMarkers(maskInline(line));
    for (const [rawFrom, rawTo] of sentenceSpans(masked)) {
      const [from, to] = trim(masked, rawFrom, rawTo);
      if (from >= to) continue;
      const part = masked.slice(from, to);
      let hit = false;
      for (const found of part.matchAll(pattern)) if (found[1] === entityId) { hit = true; break; }
      if (!hit) continue;
      const source = content.slice(lineStart + from, lineStart + to);
      const text = cleanEntitySentence(source, {nameOf});
      if (!text) continue;
      sentences.push({start: lineStart + from, end: lineStart + to, text});
    }
  }
  return sentences;
}

// 한 문단 안에서 entityId를 가리킨 자리들의 글자 위치. 나온 차례대로.
export function entityTokenPositions(content, entityId) {
  const positions = [];
  const pattern = entityRefPattern('g');
  for (const {line, lineStart} of proseLines(content)) {
    const masked = maskInline(line);
    for (const found of masked.matchAll(pattern)) if (found[1] === entityId) positions.push(lineStart + found.index);
  }
  return positions;
}

// 문장을 화면에 보일 글자로. 엔티티 참조는 대표 이름으로 바꾸고 마크다운 기호를 걷어 낸다.
export function cleanEntitySentence(source, {nameOf = () => ''} = {}) {
  let text = source;
  text = text.replace(entityRefPattern('g'), (whole, id) => nameOf(id) || '');
  text = unlinked(text);
  text = text.replace(/\[\[([^\]\n]+)\]\]/g, '$1'); // 제목만 적은 글 링크
  text = text.replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1');
  text = text.replace(/(`+)([^`]*?)\1/g, '$2');
  text = text.replace(/==([^=\n]+?)==/g, '$1');
  text = text.replace(/\*\*|__|~~/g, '');
  text = text.replace(/(^|[^\w*])\*([^*\n]+?)\*(?![\w*])/g, '$1$2');
  text = text.replace(/(^|[^\w])_([^_\n]+?)_(?!\w)/g, '$1$2');
  text = text.replace(/^\s*(?:(?:#{1,6}\s+|>\s?|[-*+]\s+|\d{1,9}[.)]\s+))+/, '');
  text = text.replace(/\|/g, ' ');
  text = text.replace(/\\([\\`*_{}\[\]()#+\-.!|>~=])/g, '$1');
  return text.replace(/\s+/g, ' ').trim();
}

// 화면에 보이는 글자(comment-logic.js의 plain)에 쓸 이름. 화면이 읽은 뒤 넣는다(features/editor/post-entities.js). 읽기 전에는 '…'
export const missingName = '볼 수 없는 참조';
let loaded = null;
export function useEntities(map) { loaded = map; }
export const entityName = id => loaded ? loaded.get(id)?.name ?? missingName : '…';
export const namedRefs = text => text.replace(entityRefPattern('g'), (_, id) => entityName(id));
