// 코멘트 처리 상태: 미해결과 해결됨 두 가지만 화면에 보인다.
// 판(comment_sets)은 DB 호환용으로만 남기고, 여기서는 루트 코멘트의 상태만 다룬다.
import { stamp } from '../../shared/post/comment-logic.js';

export const isResolved = comment => Boolean(comment?.resolved_at && !comment.reply_to);

export function visibleComments(comments, showResolved) {
  if (showResolved) return comments;
  const resolved = new Set(comments.filter(isResolved).map(comment => comment.id));
  return comments.filter(comment => !resolved.has(comment.id) && !resolved.has(comment.reply_to));
}

export const resolvedCount = places => places.reduce((sum, place) =>
  sum + (place.ask ? 0 : place.comments.filter(isResolved).length), 0);

// 글쓴이는 해결·다시 열기, 요청자는 자기 코멘트 다시 열기만 할 수 있다. 실제 권한은 DB 함수가 다시 확인한다.
export function canChangeThread({comment, me, writer}) {
  if (!me || !comment || comment.reply_to || writer === comment.writer) return false;
  return me === writer || (me === comment.writer && isResolved(comment));
}

export function threadStateText(comment, names = new Map()) {
  if (!comment || comment.reply_to) return '';
  const who = key => names.get(key) ?? key;
  if (isResolved(comment)) {
    return ['해결됨', comment.resolved_by && who(comment.resolved_by), comment.resolved_at && stamp(comment.resolved_at)]
      .filter(Boolean).join(' · ');
  }
  if (comment.reopened_at) {
    return ['미해결', '다시 열림', comment.reopened_by && who(comment.reopened_by), stamp(comment.reopened_at)]
      .filter(Boolean).join(' · ');
  }
  return '미해결';
}

// 남길 때의 버전이 지금 버전보다 앞이면 그때 글 보기 대상이다.
export function oldVersionId(versions, comment) {
  const at = versions.indexOf(comment?.draft_version_id);
  return at >= 0 && at < versions.length - 1 ? versions[at] : null;
}

export function threadAction(client, {comment, me, writer, notice, act, onChange}) {
  if (!canChangeThread({comment, me, writer})) return;
  act(isResolved(comment) ? '다시 열기' : '해결', async ({currentTarget:button}) => {
    button.disabled = true;
    try {
      const {data, error} = await client.schema('blog').rpc('set_comment_resolved', {
        p_comment:comment.id, p_resolved:!isResolved(comment), p_revision:comment.thread_revision
      });
      if (error) throw error;
      Object.assign(comment, data);
      // MCP와 같은 DB 상태를 읽어 해결·재개한 사람과 때를 화면에도 맞춘다.
      const {data:fresh} = await client.schema('blog').from('comments')
        .select('resolved_at,resolved_by,reopened_at,reopened_by,thread_revision').eq('id', comment.id).maybeSingle();
      if (fresh) Object.assign(comment, fresh);
      else if (isResolved(comment)) comment.resolved_by ??= me;
      else {
        comment.resolved_by = null;
        comment.reopened_by = me;
        comment.reopened_at ??= new Date().toISOString();
      }
      notice.ok(isResolved(comment) ? '해결했어요.' : '다시 열었어요.');
      onChange?.(comment);
    } catch {
      notice.bad('처리하지 못했어요. 글을 다시 열어 상태와 권한을 확인해 주세요.');
    } finally { button.disabled = false; }
  });
}
