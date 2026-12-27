// 글묶음의 셈. 화면 없이 Node 테스트로 확인한다.
// 묶음에 든 글. links: [{group_id, draft_id}]. 휴지통의 글은 빠진다. 먼저 쓴 글부터.
export function groupPosts(group, links, drafts) {
  const inside = new Set(links.filter(link => link.group_id === group.id).map(link => link.draft_id));
  return drafts.filter(draft => inside.has(draft.id) && !draft.trashed_at)
    .sort((a, b) => new Date(a.created_at) - new Date(b.created_at) || a.id.localeCompare(b.id));
}
