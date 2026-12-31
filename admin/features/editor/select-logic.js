// 고른 글자를 엔티티로 이을 때 본문의 어디를 바꿀지 찾는다. 화면 없이 셈만 한다(Node 테스트로 확인).
import { entityRef, entityTokenPositions } from '../../shared/post/entity-ref.js';

// 자리를 확인할 때만 쓰는 번호와 이름. 저장하지 않는다.
export const probeId = '00000000-0000-4000-8000-000000000000';
export const probeName = '\uE000';

// 링크, 코드, 주소, 이미 있는 참조 안의 글자는 바꾸지 않는다.
const kept = /\[\[[^\]\n]*\]\]|!?\[[^\]\n]*\]\([^)\n]*\)|\(\(ref:[^)\n]*\)\)|(`+)[^`]*\1|<?https?:\/\/[^\s<>)\]]+>?/g;

// source: 문단 원문. shown: 화면에 보이는 문단 글자. start, end: 그 안에서 고른 자리.
// render(원문): 그 원문이 화면에 보이는 글자(probeId는 probeName으로 보여야 한다).
// 돌려주는 값: 원문에서 바꿀 {from, to}. 참조로 바꿨을 때 고른 자리만 달라지는 곳이 없으면 null.
export function linkSpot({source, shown, start, end, render}) {
  const word = shown.slice(start, end);
  if (!word || word.includes('\n')) return null;
  const want = shown.slice(0, start) + probeName;
  const plain = render(source);
  if (plain.slice(0, end) !== shown.slice(0, end)) return null; // 요소가 더 그린 글자가 있으면 자리를 알 수 없다
  const expected = want + plain.slice(end);
  const skip = [...source.matchAll(kept)].map(found => [found.index, found.index + found[0].length]);
  for (let from = source.indexOf(word); from !== -1; from = source.indexOf(word, from + 1)) {
    const to = from + word.length;
    if (skip.some(([a, b]) => from < b && to > a)) continue;
    const next = source.slice(0, from) + entityRef(probeId) + source.slice(to);
    if (entityTokenPositions(next, probeId).includes(from) && render(next) === expected) return {from, to};
  }
  return null;
}

// 본문에서 index번째 문단이 시작하는 자리. 문단은 본문을 차례대로 나눈 것이라 앞에서부터 찾는다. 못 찾으면 -1
export function paragraphAt(body, contents, index) {
  let at = 0;
  for (let i = 0; i < index; i++) {
    const found = body.indexOf(contents[i], at);
    if (found !== -1) at = found + contents[i].length;
  }
  return body.indexOf(contents[index], at);
}
