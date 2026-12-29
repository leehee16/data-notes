// 쓰는 칸의 Enter와 Shift+Enter. Enter는 새 문단(빈 줄), Shift+Enter는 문단 안 줄바꿈(줄바꿈 하나)이다.
// 저장하는 글은 그대로 마크다운이고, 문단은 빈 줄에서 나뉜다(DB의 blog.split_paragraphs).
// 돌려주는 값은 {from, to, insert}. null이면 편집기가 원래 하던 대로 한다(목록·인용 이어 쓰기, 코드와 표의 새 줄).
const FENCE = /^ {0,3}(```|~~~)[ \t]*(\S*)/;
const PROSE_BOXES = ['key', 'note', 'warn']; // 안에 글을 쓰는 상자
const ITEM = /^( {0,3}|\s*)([-*+]|\d{1,9}[.)])([ \t]+|$)/;
const DELIMITER = /^\s*\|?\s*:?-+:?\s*(\|\s*:?-*:?\s*)+$/;

// 커서 줄이 든 상자. 상자 밖이면 null, 여는 줄 위면 {opening:true}.
function boxAt(lines, at) {
  let open = null;
  for (let i = 0; i <= at; i++) {
    const found = FENCE.exec(lines[i]);
    if (!found) continue;
    if (!open) open = {mark:found[1], name:found[2], line:i};
    else if (open.mark === found[1]) { if (i === at) return {closing:true}; open = null; }
  }
  return open && {name:open.name, opening:open.line === at, line:open.line};
}

export function lineBreak(doc, from, to, {soft = false} = {}) {
  const lines = doc.split('\n');
  const at = doc.slice(0, from).split('\n').length - 1;
  const start = doc.lastIndexOf('\n', from - 1) + 1;
  const head = doc.slice(from ? start : 0, from);
  const box = boxAt(lines, at);
  if (box && !box.closing && (box.opening || !PROSE_BOXES.includes(box.name))) return null;
  // 같은 덩어리: 빈 줄이나 상자 첫 줄 뒤부터 커서 줄까지
  let first = at;
  while (first > 0 && first - 1 !== box?.line && lines[first - 1].trim() && !FENCE.test(lines[first - 1])) first--;
  const block = lines.slice(first, at + 1);
  const next = lines[at + 1] ?? '';
  if (/^\s*\|/.test(lines[at]) || block.some(line => line.includes('|') && DELIMITER.test(line)) || DELIMITER.test(next) && next.includes('|')) return null;
  const item = [...block].reverse().map(line => ITEM.exec(line)).find(Boolean);
  if (!item && /^( {4}|\t)/.test(lines[first])) return null; // 들여쓴 코드
  if (soft) {
    if (item) return {from, to, insert:'\n' + ' '.repeat(item[1].length + item[2].length + 1)};
    const quote = /^ {0,3}(>[ \t]?)+/.exec(lines[at]);
    return {from, to, insert:'\n' + (quote && head.length >= quote[0].length ? quote[0] : '')};
  }
  if (item) {
    // 빈 목록 줄에서 Enter: 목록을 끝내고 빈 줄을 하나 둔다. 그래야 다음 글이 목록에 붙지 않는다.
    const line = lines[at], empty = ITEM.exec(line);
    if (from === to && from === start + line.length && empty && !empty[1] && empty[0] === line && at > 0 && lines[at - 1].trim()) return {from:start, to:from, insert:'\n'};
    return null;
  }
  if (/^ {0,3}>/.test(lines[first]) || !head.trim()) return null;
  return {from, to, insert:'\n\n'};
}
