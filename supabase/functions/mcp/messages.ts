import { Refusal } from "./posts.ts";

type Client = {
  rpc(name: string, args: Record<string, unknown>): PromiseLike<{
    data: unknown; error: {code: string} | null;
  }>;
};

async function call(db: Client, name: string, args: Record<string, unknown>) {
  const {data, error} = await db.rpc(name, args);
  if (!error) return data;
  if (error.code === "42501") throw new Refusal("메시지 권한과 수신 계정을 확인해 주세요.");
  if (error.code === "22023") throw new Refusal("입력값을 확인해 주세요. 같은 요청 번호는 같은 수신자와 본문으로만 다시 쓸 수 있어요.");
  throw new Error(error.code);
}

export function sendMessage(db: Client, input: {recipient: string; body: string; request_id: string}) {
  return call(db, "send_message", {
    p_recipient: input.recipient, p_body: input.body, p_request_id: input.request_id,
  });
}

export function listMessages(db: Client, input: {box: string; limit: number; before?: string; id?: string}) {
  return call(db, "list_messages", {
    p_box: input.box, p_limit: input.limit, p_before: input.before ?? null, p_id: input.id ?? null,
  });
}

export function messageRecipients(db: Client) {
  return call(db, "message_recipients", {});
}
