// 글 읽음 상태(blog.draft_reads)의 셈과 고르기. 화면 없이 Node 테스트로 확인한다.
// 줄이 없으면 안 읽음, 있으면 읽음, 읽은 리비전보다 글이 새로우면 '읽은 뒤 수정됨'.
export const readModes = [['all', '전체'], ['unread', '안 읽음'], ['read', '읽음']];

export function readState(draft, read) {
  if (!read) return {kind:'unread', label:'안 읽음', edited:false, note:''};
  const edited = Number(draft?.revision) > Number(read.read_revision);
  return {kind: edited ? 'read-edited' : 'read', label:'읽음', edited, note: edited ? '읽은 뒤 수정됨' : ''};
}

export function matchesRead(draft, read, mode) {
  if (mode === 'unread') return !read;
  if (mode === 'read') return Boolean(read);
  return true;
}

export function filterByRead(drafts, reads, mode) {
  return drafts.filter(draft => matchesRead(draft, reads.get(draft.id) ?? null, mode));
}

// 고른 글들 가운데 안 읽음·읽음의 수. 읽은 뒤 수정된 글도 읽음에 든다
export function readCounts(drafts, reads) {
  let unread = 0;
  for (const draft of drafts) if (!reads.get(draft.id)) unread += 1;
  return {all:drafts.length, unread, read:drafts.length - unread};
}

// 칩에 적을 글자: 전체 / 안 읽음 (N) / 읽음
export function readChipLabels(counts) {
  return {all:'전체', unread:`안 읽음 (${counts.unread})`, read:'읽음'};
}

// 읽음으로 표시할 때 남길 줄. 지금 글 리비전을 적는다. at은 시험을 위해 받는다
export function readRowFor(draft, at = new Date().toISOString()) {
  return {draft_id:draft.id, read_revision:draft.revision, read_at:at};
}
