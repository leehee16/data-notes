// 도구가 하는 일. db는 부른 사람의 토큰을 단 Supabase 클라이언트라, 보이는 줄과 쓸 수 있는 줄은 DB 정책이 가른다.
// 다른 패키지를 부르지 않아서 Node 시험(tests/mcp.test.mjs)이 그대로 읽는다.
import { guide } from "./guide.ts";

// deno-lint-ignore no-explicit-any
type Db = any;
// 부른 에이전트에게 그대로 보여 줄 까닭
export class Refusal extends Error {}

const noAccount = "이 계정은 작업공간을 쓸 수 없어요.";
function check(error: {code?: string; message?: string} | null) {
  if (!error) return;
  if (error.code === "42501") throw new Refusal("이 계정에는 글 관리 쓰기 권한이 없어요.");
  if (error.code === "23514") throw new Refusal("제목은 1~200자, 태그는 10개까지, 태그 하나는 40자까지예요.");
  throw new Error(`${error.code ?? ""} ${error.message ?? ""}`);
}
async function me(db: Db): Promise<string> {
  const {data, error} = await db.schema("blog").rpc("login_writer");
  check(error);
  if (!data) throw new Refusal(noAccount);
  return data;
}

// 도구를 돌리기 전에 DB에 묻는다. 메뉴 권한과, 에이전트면 '계정 관리'에서 켠 도구
export async function allowed(db: Db, tool: string) {
  const {data, error} = await db.rpc("tool_allowed", {p_tool: tool});
  check(error);
  if (data !== true) throw new Refusal("이 계정에는 이 도구가 꺼져 있거나 권한이 없어요. 작업공간의 '계정 관리'에서 정해요.");
}

// 때는 한국 시간으로 주고받는다
export const korean = (at: string | null) => at && new Date(Date.parse(at) + 9 * 3600e3).toISOString().slice(0, 19) + "+09:00";
export function moment(text: string) {
  const at = Date.parse(/^\d{4}-\d\d-\d\d$/.test(text) ? text + "T00:00:00+09:00" : /(Z|[+-]\d\d:?\d\d)$/.test(text) ? text : text + "+09:00");
  if (Number.isNaN(at)) throw new Refusal("since는 2026-12-28이나 2026-12-28T09:00:00+09:00처럼 적어 주세요.");
  return new Date(at).toISOString();
}
// 낱말을 글자 그대로 찾는 ilike 무늬. or() 안에 넣으려고 따옴표로 감싼다
export const like = (word: string) => '"' + ("%" + word.replace(/[\\%_]/g, "\\$&") + "%").replace(/[\\"]/g, "\\$&") + '"';

// 같은 계정의 같은 key는 늘 같은 글. SQL의 blog.write_draft와 같은 번호가 나온다(uuid v5)
export async function postId(writer: string, key: string) {
  const space = Uint8Array.from("6ba7b8119dad11d180b400c04fd430c8".match(/../g)!, pair => parseInt(pair, 16)); // 표준에 정해진 URL 이름 공간
  const name = new TextEncoder().encode(`hojinlee.com/notes/${writer}/${key}`);
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-1", new Uint8Array([...space, ...name]))).slice(0, 16);
  hash[6] = hash[6] & 0x0f | 0x50;
  hash[8] = hash[8] & 0x3f | 0x80;
  const hex = Array.from(hash, byte => byte.toString(16).padStart(2, "0")).join("");
  return hex.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, "$1-$2-$3-$4-$5");
}

// ```ask 이름 → 질문. 화면의 askBlock(admin/features/editor/comment-logic.js)과 같은 규칙
export function question(paragraph: string) {
  const [first, ...rest] = paragraph.split("\n");
  if (!/^```ask +\S/.test(first)) return null;
  if (/^\s{0,3}```\s*$/.test(rest.at(-1) ?? "")) rest.pop();
  return rest.join("\n").trim();
}

const columns = "id,title,category,topics,writer,revision,created_at,updated_at,publications(comments_public,revision,published_at)";
// deno-lint-ignore no-explicit-any
const summary = ({publications: shown, topics, created_at, updated_at, ...row}: any) => ({
  ...row, tags: topics, state: !shown ? "private" : shown.comments_public ? "post_and_comments" : "post",
  created_at: korean(created_at), updated_at: korean(updated_at),
  ...shown && {published_at: korean(shown.published_at), published_revision: shown.revision},
});

export async function writingGuide(db: Db) {
  const blog = db.schema("blog"), key = await me(db);
  const [account, categories, tags] = await Promise.all([
    db.from("account").select("name").eq("key", key).maybeSingle(),
    blog.from("categories").select("name").order("position"),
    blog.from("tags").select("name").order("name"),
  ]);
  for (const {error} of [account, categories, tags]) check(error);
  const names = (rows: {name: string}[]) => rows.map(({name}) => name).join(", ") || "없음";
  return `로그인한 계정: ${account.data?.name ?? key} (${key})\n카테고리: ${names(categories.data)}\n태그: ${names(tags.data)}\n\n${guide}`;
}

export async function listPosts(db: Db, {query, category, tag, writer, limit}: {query?: string; category?: string; tag?: string; writer?: string; limit: number}) {
  await me(db);
  let found = db.schema("blog").from("drafts").select(columns, {count: "exact"}).is("trashed_at", null);
  if (category) found = found.eq("category", category);
  if (tag) found = found.contains("topics", [tag]);
  if (writer) found = found.eq("writer", writer);
  for (const word of query?.split(/\s+/).filter(Boolean) ?? []) found = found.or(["title", "category", "body"].map(column => `${column}.ilike.${like(word)}`).join(","));
  const {data, count, error} = await found.order("created_at", {ascending: false}).order("id").limit(limit);
  check(error);
  return {total: count, posts: data.map(summary)};
}

export async function readPost(db: Db, {id}: {id: string}) {
  const [key, {data, error}] = await Promise.all([me(db),
    db.schema("blog").from("drafts").select(columns + ",body").eq("id", id).is("trashed_at", null).maybeSingle()]);
  check(error);
  if (!data) throw new Refusal("그 번호의 글이 없어요. list_posts로 번호를 확인해 주세요.");
  const {body, ...row} = data;
  return {...summary(row), mine: data.writer === key, body};
}

export async function listComments(db: Db, {post_id, since, writer, limit}: {post_id?: string; since?: string; writer?: string; limit: number}) {
  await me(db);
  let found = db.schema("blog").from("comments")
    .select("created_at,writer,quote,content,draft_paragraphs!inner(position,content,draft_id,drafts!inner(title,trashed_at))", {count: "exact"})
    .is("draft_paragraphs.drafts.trashed_at", null);
  if (post_id) found = found.eq("draft_paragraphs.draft_id", post_id);
  if (since) found = found.gte("created_at", moment(since));
  if (writer) found = found.eq("writer", writer);
  const {data, count, error} = await found.order("created_at", {ascending: false}).order("id").limit(limit);
  check(error);
  // deno-lint-ignore no-explicit-any
  return {total: count, comments: data.map(({draft_paragraphs: place, created_at, writer, quote, content}: any) => {
    const asked = question(place.content);
    return {post_id: place.draft_id, post_title: place.drafts.title, writer, created_at: korean(created_at), in_post: place.position !== null,
      ...asked === null ? {kind: "comment", paragraph: place.content, quote} : {kind: "answer", question: asked}, content};
  })};
}

type Fields = {title?: string; body?: string; category?: string; tags?: string[]};
const written = ({tags, ...fields}: Fields) => Object.fromEntries(Object.entries({...fields, topics: tags}).filter(([, value]) => value !== undefined));

// 본문의 [[제목]]을 글 링크로. SQL의 blog.write_draft와 같은 함수를 쓴다
async function linked(db: Db, body?: string) {
  if (!body?.includes("[[")) return body;
  const {data, error} = await db.schema("blog").rpc("link_titles", {p_body: body});
  check(error);
  return data as string;
}

export async function createPost(db: Db, {key, ...fields}: Fields & {key: string}) {
  const drafts = () => db.schema("blog").from("drafts");
  const id = await postId(await me(db), key);
  const made = await drafts().insert({id, ...written({...fields, body: await linked(db, fields.body)})}).select(columns).single();
  if (made.error?.code !== "23505") {
    check(made.error);
    return {created: true, ...summary(made.data)};
  }
  const {data, error} = await drafts().select(columns + ",trashed_at").eq("id", id).single();
  check(error);
  const {trashed_at, ...row} = data;
  if (trashed_at) throw new Refusal("이 key로 쓴 글이 휴지통에 있어요. 새 글이면 다른 key를 써 주세요.");
  return {created: false, ...summary(row)};
}

export async function updatePost(db: Db, {id, revision, ...fields}: Fields & {id: string; revision: number}) {
  if (!Object.keys(written(fields)).length) throw new Refusal("바꿀 칸(title, body, category, tags)을 하나는 적어 주세요.");
  const key = await me(db), drafts = () => db.schema("blog").from("drafts");
  const changes = written({...fields, body: await linked(db, fields.body)});
  const {data, error} = await drafts().update(changes).eq("id", id).eq("writer", key).eq("revision", revision).is("trashed_at", null).select(columns).maybeSingle();
  check(error);
  if (data) return summary(data);
  const now = await drafts().select("writer,revision,trashed_at").eq("id", id).maybeSingle();
  check(now.error);
  if (!now.data) throw new Refusal("그 번호의 글이 없어요. list_posts로 번호를 확인해 주세요.");
  if (now.data.trashed_at) throw new Refusal("휴지통에 있는 글이에요.");
  if (now.data.writer !== key) throw new Refusal(`쓴 계정(${now.data.writer})만 고칠 수 있는 글이에요.`);
  if (now.data.revision !== revision) throw new Refusal(`그 사이에 글이 바뀌었어요(지금 revision ${now.data.revision}). read_post로 다시 읽고 고쳐 주세요.`);
  throw new Refusal("이 계정에는 글 관리 쓰기 권한이 없어요.");
}
