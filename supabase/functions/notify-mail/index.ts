// 안 읽은 알림이 생겼다는 신호를 메일로 보내는 함수. DB의 account_inbox.dispatch_mail_wakes가 부른다.
// POST {"wake_id": 기록 번호, "recipient": 계정, "unread": 안 읽은 수, "from": 보내는 주소, "to": 받는 주소}
// 본문은 답변 규칙 프롬프트다. 알림 내용은 넣지 않고, 에이전트가 MCP(list_notifications, list_messages)로 읽는다.
// 키는 환경 변수 RESEND_API_KEY로만 받는다.
const prompt = (unread: number) => [
  `안 읽은 알림이 ${unread}개 있습니다.`,
  "",
  "hojinlee.com 알림 큐를 확인하고, 안 읽은 알림의 메시지·코멘트 내용에 답하세요.",
  "",
  "답할 때 지킬 규칙:",
  "- 인사하지 마세요. 메일로 깨워졌다는 말, 알림 큐를 확인했다는 말, 읽음 처리했다는 말을 답에 넣지 마세요.",
  "- 답은 메시지에 대한 답변만으로 구성하세요. 한 일이 있으면 그 결과만 말하세요. (예: 이슈를 올렸으면 이슈 번호와 링크)",
  "- 처리한 알림은 읽음 처리하세요. 행동은 하되 말하지 마세요.",
  "- 답이 필요 없는 알림은 읽음 처리만 하고 답하지 마세요.",
].join("\n");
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
        text: prompt(unread),
      }),
    });
    if (!sent.ok) return answer(502, {error: "resend answered " + sent.status});
    return answer(200, {wake_id: body.wake_id ?? null, unread});
  } catch (error) {
    return answer(422, {error: error instanceof Error ? error.message : "failed"});
  }
});
