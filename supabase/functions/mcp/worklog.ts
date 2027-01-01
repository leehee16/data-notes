// 작업일지 도구가 하는 일. 저장과 찾기는 DB 함수 work.log_task, work.list_tasks가 하고, 권한도 거기서 가른다.
// 다른 패키지를 부르지 않아서 Node 시험(tests/mcp.test.mjs)이 그대로 읽는다.
import { korean, Refusal } from "./posts.ts";

// deno-lint-ignore no-explicit-any
type Db = any;

function check(error: {code?: string; message?: string} | null) {
  if (!error) return;
  if (error.code === "22023" && /[가-힣]/.test(error.message ?? "")) throw new Refusal(error.message!);
  if (error.code === "42501") throw new Refusal("이 계정에는 작업일지 권한이 없어요.");
  throw new Error(`${error.code ?? ""} ${error.message ?? ""}`);
}

export async function logTask(db: Db, {epic: _epic, ...task}: Record<string, unknown>) { // 에픽은 더 적지 않는다(#472)
  const {data, error} = await db.schema("work").rpc("log_task", {p_task: task});
  check(error);
  return data;
}

export async function listTasks(db: Db, {writer, from, to, query, tag, limit}: {writer?: string; from?: string; to?: string; query?: string; tag?: string; limit: number}) {
  const words = query?.split(/\s+/).filter(Boolean);
  const {data, error} = await db.schema("work").rpc("list_tasks",
    {p_writer: writer ?? null, p_from: from ?? null, p_to: to ?? null, p_words: words?.length ? words : null, p_limit: limit,
      ...tag ? {p_tag: tag} : {}});
  check(error);
  // deno-lint-ignore no-explicit-any
  return {...data, last_recorded_at: korean(data.last_recorded_at), tasks: data.tasks.map(({epic: _epic, ...task}: any) => ({...task, recorded_at: korean(task.recorded_at)}))};
}
