// 에이전트가 주소로 넣은 이미지를 받아 버킷 images에 두는 함수. SQL 함수 blog_add_image가 부른다.
// POST {"id": 이미지 번호}: images 표에 source만 있고 파일이 아직 없는 줄이면 받아서 file_path, file_type, width, height를 채운다.
// 할 일은 표에 있는 줄뿐이라 키 없이 받는다(clipboard의 cleanup과 같은 방식). 안 됐으면 까닭을 답하고 줄은 그대로 둔다(net._http_response에 남는다).
import {imageSize} from "npm:image-size@2.0.2";

const BUCKET = "images";
const MAX = 20 * 1024 * 1024;
const TYPES: Record<string, string> = {jpg: "image/jpeg", png: "image/png", gif: "image/gif", webp: "image/webp", svg: "image/svg+xml"};

const answer = (status: number, body: Record<string, unknown>) => Response.json(body, {status, headers: {"cache-control": "no-store"}});

Deno.serve(async req => {
  if (req.method !== "POST") return answer(405, {error: "method"});
  const base = Deno.env.get("SUPABASE_URL"), service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!base || !service) return answer(503, {error: "server settings"});
  const auth = {apikey: service, authorization: "Bearer " + service};
  try {
    const id = (await req.json())?.id;
    if (!/^[0-9a-f-]{36}$/i.test(id)) return answer(400, {error: "id"});
    const waiting = `${base}/rest/v1/images?id=eq.${id}&file_path=is.null`;
    const found = await fetch(waiting + "&select=user_id,source", {headers: auth, signal: AbortSignal.timeout(8000)});
    if (!found.ok) return answer(503, {error: "could not read images"});
    const [row] = await found.json();
    if (!row) return answer(404, {error: "nothing to fetch"});

    const response = await fetch(row.source, {signal: AbortSignal.timeout(20000)}); // data: 주소도 읽는다
    if (!response.ok) return answer(422, {error: "source answered " + response.status});
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (bytes.length > MAX) return answer(422, {error: "larger than 20MB"});
    const size = imageSize(bytes), type = TYPES[size.type ?? ""];
    if (!type) return answer(422, {error: "not a jpg, png, gif, webp or svg image"});
    const turned = (size.orientation ?? 1) > 4; // 옆으로 찍은 사진

    const path = `${row.user_id}/${id}.${size.type}`;
    const stored = await fetch(`${base}/storage/v1/object/${BUCKET}/${path}`, {
      method: "POST", headers: {...auth, "content-type": type, "x-upsert": "true"}, body: bytes, signal: AbortSignal.timeout(30000),
    });
    if (!stored.ok) return answer(503, {error: "could not store the file"});
    const saved = await fetch(waiting, {
      method: "PATCH", headers: {...auth, "content-type": "application/json", prefer: "return=minimal"}, signal: AbortSignal.timeout(8000),
      body: JSON.stringify({file_path: path, file_type: type, width: turned ? size.height : size.width, height: turned ? size.width : size.height}),
    });
    return saved.ok ? answer(200, {id}) : answer(503, {error: "could not save the row"});
  } catch (error) {
    return answer(422, {error: error instanceof Error ? error.message : "failed"});
  }
});
