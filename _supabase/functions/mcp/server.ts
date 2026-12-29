// 도구의 이름, 설명, 받는 값. 하는 일은 posts.ts에 있다.
import { McpServer } from "@modelcontextprotocol/server";
import * as z from "zod";
import { allowed, createPost, listComments, listPosts, readPost, Refusal, updatePost, writingGuide } from "./posts.ts";

const title = z.string().trim().min(1).max(200);
const category = z.string().trim().min(1).describe("get_writing_guide가 알려 준 카테고리 이름. 처음 보는 이름이면 새로 생긴다");
const tags = z.array(z.string().trim().min(1).max(40)).max(10).describe("태그 이름. 같은 뜻이 이미 있으면 그 표기를 그대로 쓴다");
const post = z.uuid().describe("글 번호. list_posts의 id");

// deno-lint-ignore no-explicit-any
export function workspaceServer(db: any) {
  const server = new McpServer({name: "workspace", title: "작업공간", version: "0.1.0"}, {
    instructions: "호진의 작업공간에 있는 글을 읽고 쓴다. 쓴 사람은 로그인한 계정으로 저절로 적힌다. " +
      "저장한 글은 '나만 보기'이고 공개는 호진이 화면에서 한다. 글을 쓰거나 고치기 전에 get_writing_guide를 먼저 읽는다.",
  });
  // deno-lint-ignore no-explicit-any
  const tool = (name: string, about: Record<string, any>, inputSchema: any, run: (db: any, args: any) => Promise<unknown>) =>
    // deno-lint-ignore no-explicit-any
    server.registerTool(name, {...about, inputSchema}, async (args: any) => {
      try {
        await allowed(db, name);
        const result = await run(db, args);
        return {content: [{type: "text" as const, text: typeof result === "string" ? result : JSON.stringify(result)}]};
      } catch (error) {
        if (!(error instanceof Refusal)) console.error(name, error);
        return {isError: true, content: [{type: "text" as const, text: error instanceof Refusal ? error.message : "하지 못했어요. 잠시 뒤 다시 불러 주세요."}]};
      }
    });
  const reads = {readOnlyHint: true, openWorldHint: false};

  tool("get_writing_guide", {title: "글 쓰는 법 보기", annotations: reads,
    description: "글에 넣는 요소의 문법, 지금 있는 카테고리와 태그, 로그인한 계정을 알려 준다. 글을 쓰거나 고치기 전에 읽는다."},
    z.object({}), writingGuide);

  tool("list_posts", {title: "글 목록", annotations: reads,
    description: "글을 새것부터 보여 준다. 본문은 read_post로 읽는다. state는 private 나만 보기, post 글만 공개, post_and_comments 글과 코멘트 공개. " +
      "published_revision이 revision보다 작으면 공개한 뒤에 바뀐 글이다."},
    z.object({
      query: z.string().optional().describe("찾을 낱말. 띄어 쓴 낱말이 제목, 카테고리, 본문에 모두 있는 글만"),
      category: z.string().optional().describe("카테고리 이름"),
      tag: z.string().optional().describe("태그 이름"),
      writer: z.string().optional().describe("쓴 계정의 key. 예: claude, hojin"),
      limit: z.int().min(1).max(100).default(20),
    }), listPosts);

  tool("read_post", {title: "글 읽기", annotations: reads,
    description: "글 하나의 본문(마크다운)과 revision을 읽는다. 고치려면 이 revision을 update_post에 넣는다. mine이 true인 글만 고칠 수 있다."},
    z.object({id: post}), readPost);

  tool("list_comments", {title: "코멘트와 답", annotations: reads,
    description: "글에 남긴 코멘트와 질문 칸의 답을 새것부터 보여 준다. kind가 answer면 question에 대한 답이다. quote는 고른 문구이고, 없으면 paragraph 전체에 남긴 것이다. " +
      "in_post가 false면 지금 글에는 없는 문단이다."},
    z.object({
      post_id: post.optional(),
      since: z.string().optional().describe("이때부터 남긴 것만. 2026-12-28 또는 2026-12-28T09:00:00+09:00. 날짜만 적으면 한국 시간"),
      writer: z.string().optional().describe("남긴 계정의 key"),
      limit: z.int().min(1).max(200).default(50),
    }), listComments);

  tool("create_post", {title: "새 글", annotations: {readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false},
    description: "새 글을 '나만 보기'로 저장한다. 같은 key로 다시 부르면 새 글을 만들지 않고 이미 있는 글을 알려 준다(created가 false)."},
    z.object({
      key: z.string().trim().min(1).max(200).describe("내 글 안에서 이 글을 가리키는 이름. 영어 소문자와 하이픈. 예: sample-size"),
      title, body: z.string().min(1).describe("마크다운 본문"), category, tags: tags.default([]),
    }), createPost);

  tool("update_post", {title: "글 고치기", annotations: {readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false},
    description: "내가 쓴 글을 고친다. 적은 칸만 바뀌고, body는 고친 본문 전체를 넣는다. 읽은 뒤에 글이 바뀌었으면 덮어쓰지 않고 멈춘다. " +
      "공개한 글은 호진이 다시 공개해야 방문자에게 바뀐 내용이 보인다."},
    z.object({
      id: post, revision: z.int().min(1).describe("read_post가 준 revision"),
      title: title.optional(), body: z.string().min(1).optional(), category: category.optional(), tags: tags.optional(),
    }), updatePost);

  return server;
}
