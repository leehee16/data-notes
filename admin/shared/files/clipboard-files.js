// 클립보드의 이미지·파일. 파일은 비공개 버킷에, 목록은 clipboard.items에 둔다(content는 파일 이름).
export const fileBucket = 'clipboard-files';
export const maxFileSize = 50 * 1024 * 1024;

export const isImage = row => /^image\/(png|jpeg|gif|webp|bmp|svg\+xml)$/.test(row.file_type ?? '');

export function fileSize(bytes) {
  if (!Number.isFinite(bytes)) return '';
  if (bytes < 1024) return bytes + 'B';
  return bytes < 1024 * 1024 ? Math.round(bytes / 1024) + 'KB' : (bytes / 1024 / 1024).toFixed(1) + 'MB';
}

// 붙여넣기·끌어 놓기에서 파일만 고른다. 글이 같이 있으면(엑셀 칸 등) 글로 다루고,
// 그 글이 파일 이름뿐이면(맥 Finder 복사) 파일로 다룬다.
export function pastedFiles(data) {
  const files = [...(data?.files ?? [])];
  if (!files.length) return [];
  const text = data.getData?.('text/plain')?.trim() ?? '';
  const names = new Set(files.map(file => file.name));
  return !text || text.split(/[\r\n]+/).every(line => names.has(line.trim())) ? files : [];
}

// 화면 캡처는 이름이 모두 image.png라 시각을 붙인다.
export function fileName(file, now = new Date()) {
  if (file.name && !/^image\.[a-z]+$/i.test(file.name)) return file.name.slice(-200);
  const stamp = new Intl.DateTimeFormat('ko-KR', {month:'2-digit', day:'2-digit', hour:'2-digit', minute:'2-digit',
    second:'2-digit', hour12:false, timeZone:'Asia/Seoul'}).format(now);
  const extension = (file.type.split('/')[1] || 'png').replace('jpeg', 'jpg').replace('svg+xml', 'svg');
  return `이미지 ${stamp}.${extension}`;
}

export async function uploadFile(client, owner, file, details, signal) {
  const name = fileName(file);
  const type = file.type || 'application/octet-stream';
  const extension = /\.([A-Za-z0-9]{1,10})$/.exec(name)?.[1].toLowerCase();
  // 저장소 경로에는 한글을 못 써서 이름은 표에만 둔다.
  const path = `${owner}/${crypto.randomUUID()}${extension ? '.' + extension : ''}`;
  const uploaded = await client.storage.from(fileBucket).upload(path, file, {contentType:type});
  if (uploaded.error) throw uploaded.error;
  const {error} = await client.schema('clipboard').from('items')
    .insert({content:name, file_path:path, file_type:type, file_size:file.size, ...details}).abortSignal(signal);
  if (error) throw error;
}

// 목록의 파일마다 1시간짜리 주소를 붙인다(row.url). 다시 읽을 때 그림이 깜빡이지 않게 50분 동안 재사용.
export function createFileLinks(client) {
  const cache = new Map();
  return async rows => {
    const now = Date.now();
    const missing = [...new Set(rows.map(row => row.file_path).filter(path => path && !(cache.get(path)?.until > now)))];
    if (missing.length) {
      const {data, error} = await client.storage.from(fileBucket).createSignedUrls(missing, 3600);
      if (!error) for (const entry of data ?? []) {
        if (entry.signedUrl) cache.set(entry.path, {url:entry.signedUrl, until:now + 50 * 60 * 1000});
      }
    }
    for (const row of rows) if (row.file_path) row.url = cache.get(row.file_path)?.url ?? null;
  };
}

async function fetchBlob(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error('File unavailable');
  return response.blob();
}

async function asPng(url) {
  const blob = await fetchBlob(url);
  if (blob.type === 'image/png') return blob;
  const bitmap = await createImageBitmap(blob);
  const canvas = document.createElement('canvas');
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  canvas.getContext('2d').drawImage(bitmap, 0, 0);
  return new Promise((resolve, reject) => canvas.toBlob(png => png ? resolve(png) : reject(new Error('No image')), 'image/png'));
}

async function download(row) {
  const href = URL.createObjectURL(await fetchBlob(row.url));
  const link = document.createElement('a');
  link.href = href;
  link.download = row.content;
  link.click();
  setTimeout(() => URL.revokeObjectURL(href), 10000);
}

// 이미지는 클립보드에 복사하고, 브라우저가 클립보드에 못 넣는 파일은 내려받는다. 돌려주는 값은 안내 문구.
export async function takeFile(row, {save = false} = {}) {
  if (!row.url) throw new Error('No link');
  if (!save && isImage(row) && row.file_type !== 'image/svg+xml') {
    // 사파리는 누른 순간에 write를 불러야 해서 그림은 약속(Promise)으로 넘긴다.
    await navigator.clipboard.write([new ClipboardItem({'image/png':asPng(row.url)})]);
    return '이미지를 복사했어요.';
  }
  await download(row);
  return '파일을 받았어요.';
}
