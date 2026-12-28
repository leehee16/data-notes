// 여러 글 고르기의 셈. 화면 없이 Node 테스트로 확인한다. chosen: 고른 글의 번호들(Set), shown: 지금 찾은 글 전부(다른 쪽 포함)
export function keepShown(chosen, shown) {
  const ids = new Set(shown.map(({id}) => id));
  return new Set([...chosen].filter(id => ids.has(id)));
}
// '모두': 하나라도 안 골랐으면 모두 고르고, 이미 모두 골랐으면 비운다.
export const pickAll = (chosen, shown) => shown.length && shown.every(({id}) => chosen.has(id)) ? new Set() : new Set(shown.map(({id}) => id));
