// blog.draft_reads를 읽고 쓴다. 로그인한 계정의 줄만 RLS가 보여 준다.
// 표가 아직 없거나 읽지 못하면 ok:false를 돌려줘 화면이 알리고, 글 목록과 읽기는 그대로 연다.
import { readRowFor } from './read-logic.js';
import { postReadSettled } from '../../shared/inbox/post-read.js';

const table = client => client.schema('blog').from('draft_reads');

// 내 읽음 줄 모두. draft_id → {draft_id, read_at, read_revision}
export async function loadReads(client, signal) {
  const failed = () => ({ok:false, reads:new Map()});
  if (signal?.aborted) return failed();
  try {
    await postReadSettled(); // 알림센터에서 방금 누른 읽음이 적힌 뒤에 읽는다
    const reads = new Map(), size = 150;
    let after = null;
    while (true) {
      if (signal?.aborted) return failed();
      let query = table(client).select('draft_id,read_at,read_revision').order('draft_id', {ascending:true}).limit(size);
      if (after) query = query.gt('draft_id', after);
      if (signal) query = query.abortSignal(signal);
      const {data, error} = await query;
      if (signal?.aborted || error || !data) return failed();
      for (const row of data) reads.set(row.draft_id, row);
      if (data.length < size) return {ok:true, reads};
      after = data.at(-1).draft_id;
    }
  } catch { return failed(); }
}

// 글 하나의 내 읽음 줄. 없으면 null
export async function loadRead(client, draftId) {
  await postReadSettled(draftId);
  const {data, error} = await table(client).select('draft_id,read_at,read_revision').eq('draft_id', draftId).maybeSingle();
  if (error) return {ok:false, read:null};
  return {ok:true, read:data ?? null};
}

// 읽음으로 표시: 지금 리비전으로 올린다(있으면 갱신)
export function saveRead(client, draft, at) {
  return table(client).upsert(readRowFor(draft, at), {onConflict:'draft_id,user_id'});
}

// 안 읽음으로 표시: 내 줄을 지운다
export function clearRead(client, draftId) {
  return table(client).delete().eq('draft_id', draftId);
}
