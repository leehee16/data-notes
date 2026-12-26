// 공개된 글 속 이미지. 저장소는 비공개라 여기서 읽어 내준다. 지금 공개된 글이 쓰는 이미지만 읽히는 것은 DB의 규칙(RLS)이 정한다.
import { publicSettings } from '../../../lib/settings';

const none = () => new Response('Not found', {status:404, headers:{'cache-control':'no-store'}});

export async function GET(request, {params}) {
  const {id} = await params;
  if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id)) return none();
  const {url, publishable_key:key} = await publicSettings();
  const read = path => fetch(url + path, {headers:{apikey:key}, cache:'no-store'});
  const found = await read(`/rest/v1/images?select=file_path,file_type&file_path=not.is.null&id=eq.${id}`);
  if (!found.ok) throw new Error('Could not read the image.');
  const [row] = await found.json();
  if (!row) return none();
  const file = await read('/storage/v1/object/authenticated/images/' + row.file_path);
  if (!file.ok) return none();
  return new Response(file.body, {headers:{
    'content-type':row.file_type,
    // 이미지 내용은 바뀌지 않는다. 공개를 거두면 5분 안에 새로 여는 사람에게는 안 보인다.
    'cache-control':'public, max-age=86400', 'vercel-cdn-cache-control':'max-age=300',
    'content-security-policy':"default-src 'none'; style-src 'unsafe-inline'; sandbox", 'x-content-type-options':'nosniff',
  }});
}
