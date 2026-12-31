// 글묶음의 셈. 화면 없이 Node 테스트로 확인한다.
// 묶음에 든 글. links: [{group_id, draft_id}]. 휴지통의 글은 빠진다.
// positions: [{group_id, draft_id, position}]. 정한 자리부터 놓고, 자리가 없는 글(새로 든 글)은 뒤에 먼저 쓴 글부터.
export function groupPosts(group, links, drafts, positions = []) {
  const inside = new Set(links.filter(link => link.group_id === group.id).map(link => link.draft_id));
  const place = new Map(positions.filter(row => row.group_id === group.id).map(row => [row.draft_id, row.position]));
  const at = draft => place.get(draft.id) ?? Number.MAX_SAFE_INTEGER;
  return drafts.filter(draft => inside.has(draft.id) && !draft.trashed_at)
    .sort((a, b) => at(a) - at(b) || new Date(a.created_at) - new Date(b.created_at) || a.id.localeCompare(b.id));
}
// 저장할 줄. ids: 화면에 놓인 차례의 글 번호
export const positionRows = (groupId, ids) => ids.map((draft_id, i) => ({group_id:groupId, draft_id, position:i + 1}));
// 목록에서 한 줄을 한 칸 옮긴다. step: -1 위, 1 아래. 끝이면 그대로
export function moved(ids, id, step) {
  const from = ids.indexOf(id), to = from + step;
  if (from < 0 || to < 0 || to >= ids.length) return ids;
  const next = [...ids];
  [next[from], next[to]] = [next[to], next[from]];
  return next;
}
