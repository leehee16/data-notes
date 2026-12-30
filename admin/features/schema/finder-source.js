// 칼럼 찾기 칸에 넘길 구조를 고른다. 지금 고른 프로젝트를 읽지 못했으면 다른 프로젝트의 구조를 대신 넘기지 않는다(null).
// 고른 프로젝트를 읽었으면 이미 읽은 프로젝트의 구조를 모두 넘긴다(찾기는 두 프로젝트를 함께 찾는다).
// projects: [{key, ...}], ready: Map(key → 읽은 구조), selected: 지금 고른 프로젝트 key
export function finderSource(projects, ready, selected) {
  if (!ready.has(selected)) return null;
  return projects.filter(({key}) => ready.has(key)).map(({key}) => ({key, ...ready.get(key)}));
}
