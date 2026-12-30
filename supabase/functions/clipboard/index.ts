// 클립보드 기기 연결 (아이폰·맥 단축어, 윈도우 단축키)
// 보내기 POST
//   글: {"text": "..."} 또는 본문 그대로
//   파일: 양식(multipart) file 필드 (글일 때를 위해 text 필드를 같이 보내도 됨), 또는 ?name=파일이름 + 본문 그대로
//   ?from=iphone|mac|windows 는 선택
// 꺼내기
//   GET: 최근 10개 {"items":[...]}. 파일은 "파일: 이름 (월-일 시:분:초)". ?format=text 는 윈도우용.
//   POST {"pick": "목록에서 고른 값"}: 글이면 글, 파일이면 파일 자체
//   GET ?file=<항목 id>: 파일 자체
// POST ?cleanup=1: 항목이 모두 지워진 파일 삭제 (pg_cron, 키 없음)
// 키는 함수 시크릿 CLIPBOARD_KEY (x-clipboard-key 헤더).
const OWNER_ID = "5b797113-584b-42dd-9347-f527b4a45589";
const BUCKET = "clipboard-files";
const MAX_TEXT = 32 * 1024;
const MAX_FILE = 50 * 1024 * 1024;
const RECENT = 10;
const DEVICES: Record<string, {source: string; os: string}> = {
  iphone: {source: "mobile_web", os: "iOS"},
  mac: {source: "desktop_web", os: "macOS"},
  windows: {source: "desktop_web", os: "Windows"},
};
const TYPES: Record<string, string> = {
  png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp",
  heic: "image/heic", heif: "image/heif", svg: "image/svg+xml", bmp: "image/bmp", pdf: "application/pdf",
  txt: "text/plain", md: "text/markdown", csv: "text/csv", json: "application/json", zip: "application/zip",
  mp4: "video/mp4", mov: "video/quicktime", mp3: "audio/mpeg", m4a: "audio/mp4",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  hwp: "application/x-hwp", hwpx: "application/hwp+zip",
};

type Item = {id: string; content: string; created_at: string; file_path: string | null; file_type: string | null; file_size: number | null};

function json(status: number, data: Record<string, unknown>) {
  return Response.json(data, {status, headers: {"cache-control": "no-store"}});
}
const fail = (status: number, message: string) => json(status, {ok: false, message, items: [message]});
const plain = (body: string) =>
  new Response(body, {headers: {"content-type": "text/plain; charset=utf-8", "cache-control": "no-store"}});

const extensionOf = (name: string) => /\.([A-Za-z0-9]{1,10})$/.exec(name)?.[1].toLowerCase() ?? "";
function typeOf(name: string, given: string) {
  const type = given.split(";")[0].trim().toLowerCase();
  if (type && type !== "application/octet-stream") return type;
  return TYPES[extensionOf(name)] ?? "application/octet-stream";
}

// 한국 시각 "12-23 14:00:07"
const kst = (iso: string) => new Date(Date.parse(iso) + 9 * 3600e3).toISOString().slice(5, 19).replace("T", " ");
const labelOf = (item: Item) => item.file_path ? `파일: ${item.content} (${kst(item.created_at)})` : item.content;

Deno.serve(async req => {
  const url = new URL(req.url);
  if (req.method !== "GET" && req.method !== "POST") return fail(405, "지원하지 않는 요청입니다");

  const key = Deno.env.get("CLIPBOARD_KEY"), base = Deno.env.get("SUPABASE_URL"),
    service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!base || !service) return fail(503, "실패: 서버 설정이 없습니다");
  const auth = {apikey: service, authorization: "Bearer " + service};
  const rest = base + "/rest/v1";
  const storage = base + "/storage/v1/object";
  const timeout = (ms = 8000) => AbortSignal.timeout(ms);

  // 남은 파일만 지우는 일이라 키 없이 받는다(매시간 DB 예약 작업이 부름).
  async function cleanup() {
    const r = await fetch(rest + "/rpc/clipboard_orphan_files", {
      method: "POST", headers: {...auth, "content-type": "application/json"}, body: "{}", signal: timeout(),
    });
    if (!r.ok) return fail(503, "실패: 정리할 파일을 읽지 못했습니다");
    const names: string[] = await r.json();
    if (names.length) {
      const removed = await fetch(`${storage}/${BUCKET}`, {
        method: "DELETE", headers: {...auth, "content-type": "application/json"},
        body: JSON.stringify({prefixes: names}), signal: timeout(20000),
      });
      if (!removed.ok) return fail(503, "실패: 파일을 지우지 못했습니다");
    }
    return json(200, {ok: true, removed: names.length});
  }

  async function read(query: string): Promise<Item[] | null> {
    const r = await fetch(`${rest}/clipboard_items?select=id,content,created_at,file_path,file_type,file_size` +
      `&user_id=eq.${OWNER_ID}&deleted_at=is.null&${query}`, {headers: auth, signal: timeout()});
    return r.ok ? await r.json() : null;
  }
  const recent = () => read(`order=created_at.desc,id.desc&limit=${RECENT}`);

  async function download(item: Item) {
    const r = await fetch(`${storage}/${BUCKET}/${item.file_path}`, {headers: auth, signal: timeout(60000)});
    if (!r.ok) return fail(404, "실패: 파일을 읽지 못했습니다");
    return new Response(r.body, {headers: {
      "content-type": item.file_type ?? "application/octet-stream",
      "content-disposition": `attachment; filename*=UTF-8''${encodeURIComponent(item.content)}`,
      "cache-control": "no-store",
    }});
  }

  const device = DEVICES[url.searchParams.get("from") ?? ""];
  async function insert(row: Record<string, unknown>) {
    const r = await fetch(rest + "/clipboard_items", {
      method: "POST", headers: {...auth, "content-type": "application/json", prefer: "return=minimal"},
      body: JSON.stringify({user_id: OWNER_ID, ...row, ...device}), signal: timeout(),
    });
    return r.ok ? json(201, {ok: true, message: "보냈습니다"}) : fail(503, "실패: 저장하지 못했습니다");
  }

  async function saveText(value: string) {
    const text = value.replace(/\r\n/g, "\n");
    if (!text.trim()) return fail(422, "실패: 보낼 글이 없습니다");
    if (new TextEncoder().encode(text).length > MAX_TEXT) return fail(413, "실패: 글은 32KB까지입니다");
    return insert({content: text});
  }

  async function saveFile(body: Blob, rawName: string, givenType: string) {
    if (!body.size) return fail(422, "실패: 빈 파일입니다");
    if (body.size > MAX_FILE) return fail(413, "실패: 파일은 50MB까지입니다");
    let name = rawName.replace(/[\\/\u0000-\u001f]/g, " ").trim().slice(-200);
    const type = typeOf(name, givenType);
    let extension = extensionOf(name);
    if (!extension) {
      extension = Object.entries(TYPES).find(([, value]) => value === type)?.[0] ?? "";
      name = (name || (type.startsWith("image/") ? "이미지" : "파일")) + (extension ? "." + extension : "");
    }
    // 저장소 경로에는 한글을 못 써서 이름은 표에만 둔다.
    const path = `${OWNER_ID}/${crypto.randomUUID()}${extension ? "." + extension : ""}`;
    const r = await fetch(`${storage}/${BUCKET}/${path}`, {
      method: "POST", headers: {...auth, "content-type": type}, body, signal: timeout(120000),
    });
    if (!r.ok) return fail(503, "실패: 파일을 올리지 못했습니다");
    return insert({content: name, file_path: path, file_type: type, file_size: body.size});
  }

  try {
    if (req.method === "POST" && url.searchParams.has("cleanup")) return await cleanup();

    if (!key) return fail(503, "실패: 서버에 키가 아직 없습니다");
    if (req.headers.get("x-clipboard-key") !== key) return fail(401, "실패: 키가 다릅니다");

    if (req.method === "GET") {
      const fileId = url.searchParams.get("file");
      if (fileId) {
        if (!/^[0-9a-f-]{36}$/i.test(fileId)) return fail(400, "실패: 항목이 없습니다");
        const rows = await read(`id=eq.${fileId}`);
        if (!rows?.[0]?.file_path) return fail(404, "실패: 항목이 없습니다");
        return await download(rows[0]);
      }
      const rows = await recent();
      if (!rows) return fail(503, "실패: 목록을 읽지 못했습니다");
      if (url.searchParams.get("format") === "text") {
        return plain(rows.map(row => row.file_path
          ? ["", row.id, row.file_type, row.file_size, row.content].join("\x1d")
          : row.content).join("\x1e"));
      }
      return json(200, {ok: true, items: rows.map(labelOf)});
    }

    const contentType = req.headers.get("content-type") ?? "";
    const name = url.searchParams.get("name");
    if (name !== null) return await saveFile(await req.blob(), name, contentType);

    if (/^multipart\/form-data/i.test(contentType)) {
      const form = await req.formData();
      const file = form.get("file"), textField = form.get("text");
      const text = typeof textField === "string" ? textField : "";
      if (!(file instanceof File)) return await saveText(typeof file === "string" ? file : text);
      // 단축어는 글·링크도 파일 칸에 글 파일로 넣어 보낸다. 그럴 때는 글로 저장한다.
      const type = typeOf(file.name, file.type);
      if (["text/plain", "text/html", "text/uri-list"].includes(type)) {
        const value = text.trim() ? text : type === "text/html" ? "" : await file.text();
        if (value && new TextEncoder().encode(value).length <= MAX_TEXT) return await saveText(value);
      }
      return await saveFile(file, file.name, file.type);
    }

    const body = await req.text();
    if (/^application\/json/i.test(contentType)) {
      let data: {text?: unknown; pick?: unknown};
      try { data = JSON.parse(body) ?? {}; } catch { return fail(400, "실패: 형식이 잘못됐습니다"); }
      if (data.pick !== undefined) {
        const same = (value: string) => value.replace(/\r\n/g, "\n").trim();
        const rows = await recent();
        const item = rows?.find(row => same(labelOf(row)) === same(String(data.pick)));
        if (!item) return fail(404, "실패: 목록에서 찾지 못했습니다");
        return item.file_path ? await download(item) : plain(item.content);
      }
      return await saveText(String(data.text ?? ""));
    }
    return await saveText(body);
  } catch {
    return fail(503, "실패: 서버에 연결하지 못했습니다");
  }
});
