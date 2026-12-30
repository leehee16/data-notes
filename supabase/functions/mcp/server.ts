// 도구의 이름, 설명, 받는 값. 하는 일은 posts.ts에 있다.
import { listPendingComments, setResolved } from "./comment-threads.ts";
import { McpServer } from "@modelcontextprotocol/server";
import * as z from "zod";
import { addComment, addHomePiece, addImage, allowed, createPost, groupPost, listComments, listPosts, planPost, readPost, Refusal, updatePost, writingGuide } from "./posts.ts";
import { listTasks, logTask } from "./worklog.ts";
import { listMessages, messageRecipients, sendMessage } from "./messages.ts";

const title = z.string().trim().min(1).max(200);
const category = z.string().trim().min(1).describe("get_writing_guide가 알려 준 카테고리 이름. 처음 보는 이름이면 새로 생긴다");
const tags = z.array(z.string().trim().min(1).max(40)).max(10).describe("태그 이름. 같은 뜻이 이미 있으면 그 표기를 그대로 쓴다");
const post = z.uuid().describe("글 번호. list_posts의 id");
const day = z.iso.date();
const line = z.string().trim().min(1).max(2000);
// 작업일지의 입력은 모르는 칸을 거절한다(strictObject)
const task = z.strictObject({
  key: z.string().trim().min(1).max(200).describe("내 기록 안에서 이 일을 가리키는 이름. 날짜가 아니라 일을 가리켜서, 같은 일은 늘 같은 key. 영어 소문자와 하이픈"),
  title: title.optional().describe("일의 이름. 처음 적을 때 꼭 넣고, 바꾸지 않으면 다음부터 뺀다"),
  log_date: day.describe("그 일을 한 날. 한국 날짜, 2026-12-29"), result: line.describe("그날의 결과 한 문장"),
  lesson: line.optional().describe("그날의 배울 것"), better_ask: line.optional().describe("다음에는 이렇게 시키면 좋다"),
  epic: z.string().trim().min(1).max(40).optional().describe("이 일이 든 에픽(한 목표를 향한 일 묶음)의 이름. 있는 에픽만 되고, 없는 이름을 적으면 있는 이름을 알려 준다"),
  tags: tags.optional(),
  requests: z.array(z.strictObject({said_on: day.describe("말한 날"), quote: line.describe("사용자가 말한 그대로")})).max(50).default([]).describe("요구사항"),
  facts: z.array(z.strictObject({
    kind: z.enum(["checked", "answered", "corrected", "decided", "made"]).describe("checked 확인, answered 답변, corrected 정정, decided 결정, made 제작"),
    subject: line.describe("대상"), value: line.describe("결과"), evidence: line.optional().describe("근거. 없으면 뺀다"),
    ref: z.int().min(1).optional().describe("이 호출 안에서 이 줄을 가리키는 번호"),
    corrects: z.int().min(1).optional().describe("이 줄이 바로잡는, 이 호출 안 앞 줄의 ref"),
    corrects_id: z.int().min(1).optional().describe("이 줄이 바로잡는, 앞서 적은 팩트의 id(list_tasks의 facts)"),
  })).max(100).default([]).describe("팩트. 확인하거나 답하거나 정한 것 하나에 한 줄"),
});

// deno-lint-ignore no-explicit-any
export function workspaceServer(db: any) {
  const server = new McpServer({name: "workspace", title: "작업공간", version: "0.4.0"}, {
    instructions: "호진의 작업공간에 있는 글과 작업일지(끝난 일)를 읽고 쓴다. 쓴 사람은 로그인한 계정으로 저절로 적힌다. " +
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
  tool("list_message_recipients", {title: "메시지 수신자", annotations: reads,
    description: "직접 메시지를 보낼 수 있는 계정의 key와 이름을 확인한다."},
    z.strictObject({}), messageRecipients);

  tool("list_messages", {title: "직접 메시지 보기", annotations: reads,
    description: "받은 메시지 또는 보낸 메시지를 최신순으로 본다. 읽음 처리는 별도다. 다음 페이지는 마지막 id를 before로 준다. 답장은 sender에게 send_message로 보낸다."},
    z.strictObject({
      box: z.enum(["received", "sent"]).default("received"), limit: z.int().min(1).max(100).default(20),
      before: z.uuid().optional(), id: z.uuid().optional(),
    }), listMessages);

  tool("send_message", {title: "직접 메시지 보내기", annotations: {destructiveHint: false, idempotentHint: true},
    description: "수신자 key로 메시지를 보낸다. 매번 새 UUID를 만들고 응답 유실 등 같은 발송 재시도에는 반드시 같은 request_id와 내용을 쓴다."},
    z.strictObject({recipient: z.string().min(1), body: z.string().min(1).max(4000), request_id: z.uuid()}), sendMessage);


  tool("list_notifications", {title:"내 알림", annotations:reads},
    z.object({before:z.string().regex(/^\d+$/).optional(),limit:z.int().min(1).max(100).default(50)}),
    async (client,{before,limit}) => {
      const {data,error} = await client.rpc("list_notifications",{p_before:before ?? null,p_limit:limit});
      if (error) throw error;
      return data;
    });
  tool("mark_notification_read", {title:"내 알림 읽음 표시", annotations:{idempotentHint:true}},
    z.object({id:z.string().regex(/^\d+$/)}), async (client,{id}) => {
      const {data,error} = await client.rpc("mark_notifications_read",{p_id:id,p_all:false});
      if (error) throw error;
      return {changed:data};
    });

  tool("get_writing_guide", {title: "글 쓰는 법 보기", annotations: reads,
    description: "글에 넣는 요소의 문법, 지금 있는 카테고리와 태그, 로그인한 계정을 알려 준다. 글을 쓰거나 고치기 전에 읽는다."},
    z.object({}), writingGuide);

  tool("list_posts", {title: "글 목록", annotations: reads,
    description: "글을 새것부터 보여 준다. 본문은 read_post로 읽는다. state는 private 나만 보기, post 글만 공개, post_and_comments 글과 코멘트 공개. planned가 true면 예약글(쓸 글의 제목과 메모)이다. " +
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
    description: "글에 남긴 코멘트와 질문 칸의 답을 새것부터 보여 준다. kind가 answer면 question에 대한 답이다. quote는 고른 문구이고, 없으면 paragraph 전체에 남긴 것이다. whole_post가 true면 문단 없이 글 전체에 남긴 것이다. " +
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

  const writes = {readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false};

  tool("group_post", {title: "묶음에 넣기", annotations: {...writes, idempotentHint: true},
    description: "글을 이미 있는 묶음에 넣는다. 묶음은 만들지 않는다. 이름이 틀리면 있는 묶음을 알려 준다."},
    z.object({post_id: post, group: z.string().trim().min(1).max(60).describe("묶음 이름")}), groupPost);

  tool("plan_post", {title: "예약글 쓰기", annotations: {...writes, destructiveHint: true},
    description: "내 예약글(list_posts에서 planned가 true)에 본문을 써서 보통 글로 만든다. 화면의 '글쓰기'와 같고, 글은 '나만 보기'다. 제목을 안 적으면 예약글의 제목 그대로다."},
    z.object({
      id: post, revision: z.int().min(1).describe("read_post가 준 revision"), body: z.string().min(1).describe("마크다운 본문"),
      title: title.optional(), category: category.optional(), tags: tags.optional(),
    }), planPost);

  tool("add_image", {title: "이미지와 표지", annotations: writes,
    description: "https 주소의 그림이나 data:image 글자(SVG 등)를 작업공간에 넣고 이미지 번호를 돌려준다. 파일은 몇 초 뒤에 들어온다. 글에는 `image` 상자에 번호를 적고, cover_of를 적으면 내가 쓴 그 글의 표지가 된다. " +
      "표지는 정사각형 SVG(viewBox=\"0 0 100 100\"): 밝은 바탕색 네모를 먼저 채우고, 아래쪽 절반에 도형 몇 개로 핵심을 그리고, 글자는 넣지 않는다."},
    z.object({source: z.string().min(1).max(200000).describe("https://… 또는 data:image/…. data: 안의 #은 %23"), cover_of: post.optional()}), addImage);

  tool("list_pending_comments", {title: "내 글의 미해결 코멘트", annotations: reads,
    description: "글쓴 계정의 미해결 요청을 읽는다. 읽음 처리하지 않는다. 다음 쪽은 next를 cursor로 보낸다. 답글은 add_comment의 reply_to로 남긴다. 답글이 달리면 해결로 바뀌어 이 목록에서 빠진다."},
    z.strictObject({limit: z.int().min(1).max(50).default(30),
      cursor: z.strictObject({created_at: z.iso.datetime({offset: true}), id: z.uuid()}).optional()}), listPendingComments);
  const thread = z.strictObject({id: z.uuid(), thread_revision: z.int().nonnegative().max(2147483647)});
  const transition = {...writes, idempotentHint: true};
  tool("resolve_comment", {title: "코멘트 해결", annotations: transition,
    description: "내 글의 요청을 해결한다. list_pending_comments에서 받은 id와 thread_revision을 보낸다."}, thread, setResolved(true));
  tool("reopen_comment", {title: "코멘트 재개", annotations: transition,
    description: "글쓴이나 요청자가 해결된 요청을 다시 연다. list_comments에서 받은 루트 id와 thread_revision을 보낸다."}, thread, setResolved(false));

  tool("add_comment", {title: "코멘트 남기기", annotations: writes,
    description: "글의 문구에 코멘트를 남기거나(post_id, quote), 글 전체에 남기거나(post_id만), 코멘트에 답글을 단다(reply_to). quote는 화면에 보이는 글자 그대로이고 글에서 한 곳만 가리켜야 한다."},
    z.object({
      content: z.string().trim().min(1).max(4000).describe("남길 말"), post_id: post.optional(),
      quote: z.string().min(1).max(500).optional().describe("코멘트를 붙일 문구. 비우면 글 전체에 남긴다"),
      reply_to: z.uuid().optional().describe("답글을 달 코멘트 번호. list_comments의 id"),
    }), addComment);

  tool("add_home_piece", {title: "홈 조각 넣기", annotations: writes,
    description: "홈에 조각을 넣는다. 방문자에게 바로 보인다. place가 bubble이면 content는 {\"text\": \"60자까지의 글\"}, billboard면 {\"show\": 조각, \"states\"?: {…}, \"every\"?: {…}}이고 " +
      "조각의 is는 box, text, dots, draw, image, block 가운데 하나다(예: {\"is\": \"text\", \"text\": \"안녕\"}). 틀리면 쓸 수 있는 칸을 알려 준다."},
    z.object({place: z.enum(["bubble", "billboard"]), content: z.record(z.string(), z.unknown())}), addHomePiece);

  tool("list_tasks", {title: "작업일지 찾기", annotations: reads,
    description: "일을 마지막으로 한 날이 늦은 것부터 테스크 번호(number), 에픽, 태그, 날짜별 줄(days), 요구사항, 팩트와 함께 보여 준다. last_recorded_at은 writer(안 적으면 모두)가 마지막으로 기록한 때다."},
    z.strictObject({
      writer: z.string().optional().describe("맡은 곳 계정의 key. 예: claude, muse"),
      from: day.optional().describe("이 날부터 한 일"), to: day.optional().describe("이 날까지 한 일"),
      query: z.string().optional().describe("띄어 쓴 낱말이 이름, 결과, 요구사항, 팩트, 배울 것, 에픽, 태그에 모두 있는 일만. '#243'은 테스크 번호"),
      epic: z.string().trim().min(1).optional().describe("이 에픽의 일만"),
      tag: z.string().trim().min(1).optional().describe("이 태그가 붙은 일만"),
      limit: z.int().min(1).max(100).default(20),
    }), listTasks);

  tool("log_task", {title: "작업일지 적기", annotations: {...writes, idempotentHint: true},
    description: "일 하나의 하루를 요구사항, 팩트까지 한 번에 적는다. 맡은 곳은 로그인한 계정이다. key는 일을 가리켜서 여러 날에 걸쳐도 같은 key를 쓴다. " +
      "같은 날 다시 부르면 그날의 result를 새 값으로 바꾸고, 다른 log_date면 날짜 줄을 더한다. 요구사항, 팩트, 태그는 없는 것만 덧붙이고 지우지 않는다. " +
      "틀린 팩트는 새 줄에 corrects_id로 그 팩트의 id를 적어 바로잡는다."},
    task, logTask);

  return server;
}
