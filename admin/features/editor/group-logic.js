// 글묶음의 셈. 화면 없이 Node 테스트로 확인한다.
// 지금 글에 있는 주제. 글이 많은 것부터. 휴지통의 글과 주제가 빈 글은 뺀다.
export function countCategories(drafts) {
  const counts = new Map();
  for (const {category, trashed_at} of drafts) if (category && !trashed_at) counts.set(category, (counts.get(category) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'ko')).map(([name]) => name);
}
// 묶음에 든 글. links: [{group_id, draft_id}]. 휴지통의 글은 빠진다. 먼저 쓴 글부터.
export function groupPosts(group, links, drafts) {
  const inside = new Set(links.filter(link => link.group_id === group.id).map(link => link.draft_id));
  return drafts.filter(draft => inside.has(draft.id) && !draft.trashed_at)
    .sort((a, b) => new Date(a.created_at) - new Date(b.created_at) || a.id.localeCompare(b.id));
}
