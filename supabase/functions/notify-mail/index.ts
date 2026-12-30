// 안 읽은 알림이 생겼다는 신호만 메일로 보내는 함수. DB의 account_inbox.dispatch_mail_wakes가 부른다.
// POST {"wake_id": 기록 번호, "recipient": 계정, "unread": 안 읽은 수, "from": 보내는 주소, "to": 받는 주소}
// 본문은 넣지 않는다. 내용은 에이전트가 MCP(list_notifications, list_messages)로 읽는다.
// 키는 환경 변수 RESEND_API_KEY로만 받는다.
const answer = (status: number, body: Record<string, unknown>) =>
  Response.json(body, {status, headers: {"cache-control": "no-store"}});

const address = (value: unknown): value is string =>
  typeof value === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);

Deno.serve(async req => {
  if (req.method !== "POST") return answer(405, {error: "method"});
  const key = Deno.env.get("RESEND_API_KEY");
  if (!key) return answer(503, {error: "server settings"});
  try {
    const body = await req.json();
    const unread = body?.unread;
    if (!Number.isInteger(unread) || unread < 1) return answer(400, {error: "unread"});
    if (!address(body?.from) || !address(body?.to)) return answer(400, {error: "address"});
    const sent = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {authorization: "Bearer " + key, "content-type": "application/json"},
      signal: AbortSignal.timeout(15000),
      body: JSON.stringify({
        from: body.from,
        to: [body.to],
        subject: `안 읽은 알림 ${unread}개`,
        text: `안 읽은 알림이 ${unread}개 있습니다. 알림 큐를 확인해 주세요.`,
      }),
    });
    if (!sent.ok) return answer(502, {error: "resend answered " + sent.status});
    return answer(200, {wake_id: body.wake_id ?? null, unread});
  } catch (error) {
    return answer(422, {error: error instanceof Error ? error.message : "failed"});
  }
});
