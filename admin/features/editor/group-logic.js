// 글묶음의 셈. 화면 없이 Node 테스트로 확인한다.
export const kinds = {series:'시리즈', project:'프로젝트'};

// 묶음에 든 글. links: [{group_id, draft_id}]. 휴지통의 글은 빠진다. 시리즈는 쓴 차례대로, 프로젝트는 최신순.
export function groupPosts(group, links, drafts) {
  const inside = new Set(links.filter(link => link.group_id === group.id).map(link => link.draft_id));
  const posts = drafts.filter(draft => inside.has(draft.id) && !draft.trashed_at)
    .sort((a, b) => new Date(a.created_at) - new Date(b.created_at) || a.id.localeCompare(b.id));
  return group.type === 'series' ? posts : posts.reverse();
}
