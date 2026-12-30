// 코멘트 처리 상태: 해결됨인 루트와 그 답글만 접는다. 해결·다시 열기는 MCP에서 한다.
// 판(comment_sets)은 DB 호환용으로만 남기고, 여기서는 루트 코멘트의 상태만 다룬다.

export const isResolved = comment => Boolean(comment?.resolved_at && !comment.reply_to);

export function visibleComments(comments, showResolved) {
  if (showResolved) return comments;
  const resolved = new Set(comments.filter(isResolved).map(comment => comment.id));
  return comments.filter(comment => !resolved.has(comment.id) && !resolved.has(comment.reply_to));
}

export const resolvedCount = places => places.reduce((sum, place) =>
  sum + (place.ask ? 0 : place.comments.filter(isResolved).length), 0);

// 남길 때의 버전이 지금 버전보다 앞이면 그때 글 보기 대상이다.
export function oldVersionId(versions, comment) {
  const at = versions.indexOf(comment?.draft_version_id);
  return at >= 0 && at < versions.length - 1 ? versions[at] : null;
}
