// 알림센터에서 글을 열거나 읽음을 누르면 글 목록의 읽음(blog.draft_reads)에도 적는다(#361). 지금 판을 읽은 것으로 남긴다.
// 글 화면이 같은 때에 읽음 상태를 읽으므로, 적는 중인 것은 postReadSettled로 기다릴 수 있다. 못 적으면 조용히 둔다.
const pending = new Map(); // 글 번호 → 적는 중인 약속

async function write(client, draftId) {
  const blog = client.schema('blog');
  const {data, error} = await blog.from('drafts').select('revision').eq('id', draftId).maybeSingle();
  if (error || !data) return;
  await blog.from('draft_reads')
    .upsert({draft_id:draftId, read_revision:data.revision, read_at:new Date().toISOString()}, {onConflict:'draft_id,user_id'});
}

export function markPostRead(client, draftId) {
  const run = write(client, draftId).catch(() => {}).finally(() => { if (pending.get(draftId) === run) pending.delete(draftId); });
  pending.set(draftId, run);
  return run;
}

// draftId를 주면 그 글, 안 주면 적는 중인 것 모두. 5초까지만 기다린다.
export function postReadSettled(draftId) {
  const waiting = draftId ? [pending.get(draftId)] : [...pending.values()];
  if (!waiting.filter(Boolean).length) return Promise.resolve();
  return Promise.race([Promise.all(waiting), new Promise(resolve => setTimeout(resolve, 5000))]);
}
