import { Refusal } from "./posts.ts";

type BlogClient = {
  schema(name: string): {
    rpc(name: string, args: Record<string, unknown>): PromiseLike<{data: unknown; error: {code?: string} | null}>;
  };
};
type Cursor = {created_at: string; id: string};

export async function listPendingComments(db: BlogClient, {limit, cursor}: {limit: number; cursor?: Cursor}) {
  const {data, error} = await db.schema("blog").rpc("list_pending_comments", {
    p_limit: limit + 1, p_before: cursor?.created_at ?? null, p_id: cursor?.id ?? null,
  });
  if (error) throw error;
  const rows = data as Cursor[];
  const comments = rows.slice(0, limit);
  const last = comments.at(-1);
  // 초 이하 정밀도를 보존한다. 같은 시각이면 UUID로 이어 간다.
  return {comments, next: rows.length > limit && last ? {created_at: last.created_at, id: last.id} : null};
}

export function setResolved(resolved: boolean) {
  return async (db: BlogClient, {id, thread_revision}: {id: string; thread_revision: number}) => {
    const {data, error} = await db.schema("blog").rpc("set_comment_resolved", {
      p_comment: id, p_resolved: resolved, p_revision: thread_revision,
    });
    if (error?.code === "40001") throw new Refusal("상태가 바뀌었어요. list_comments로 다시 확인해 주세요.");
    if (error?.code === "42501") throw new Refusal("이 코멘트를 처리할 권한이 없어요.");
    if (error) throw error;
    return data;
  };
}
