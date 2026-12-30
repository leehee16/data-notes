export function threadAction(client, {comment, me, writer, notice, act}) {
  if (!me || writer === comment.writer || (me !== writer && !(me === comment.writer && comment.resolved_at))) return;
  act(comment.resolved_at ? '재개' : '해결', async ({currentTarget:button}) => {
    button.disabled = true;
    try {
      const {data, error} = await client.schema('blog').rpc('set_comment_resolved', {
        p_comment:comment.id, p_resolved:!comment.resolved_at, p_revision:comment.thread_revision
      });
      if (error) throw error;
      Object.assign(comment, data);
      button.textContent = data.resolved_at ? '재개' : '해결';
      button.hidden = me !== writer && !data.resolved_at;
      notice.ok(data.resolved_at ? '해결했어요.' : '다시 열었어요.');
    } catch {
      notice.bad('처리하지 못했어요. 글을 다시 열어 상태와 권한을 확인해 주세요.');
    } finally { button.disabled = false; }
  });
}
