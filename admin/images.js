// 글에 쓰는 이미지. 파일은 비공개 버킷 images에, 목록은 표 images에 둔다.
// 화면에는 <img data-image="번호">를 그려 두고 show(그린 곳)를 부르면 잠깐 쓰는 주소(1시간)를 넣는다.
import { pastedFiles } from './features/clipboard/clipboard-files.js';

export const imageBucket = 'images';
const FULL = 2048, SMALL = 480; // 긴 쪽 픽셀
const LINK_MS = 50 * 60 * 1000;
const columns = 'id,file_path,small_path,file_type,width,height';

export const imagesIn = data => pastedFiles(data).filter(file => file.type.startsWith('image/'));
export const isImageFile = file => file.type.startsWith('image/') || /\.(heic|heif)$/i.test(file.name ?? '');

// 비율은 그대로, 긴 쪽이 most를 넘을 때만 줄인다.
export function fitWithin(width, height, most) {
  const scale = Math.min(1, most / Math.max(width, height));
  return {width:Math.max(1, Math.round(width * scale)), height:Math.max(1, Math.round(height * scale))};
}
// 움직이는 그림과 선 그림은 그대로, 작은 PNG(화면 캡처)도 글자가 흐려지지 않게 그대로 둔다. 사진은 다시 그려서 줄인다(찍은 곳 정보도 같이 빠진다).
export const keepsFile = (type, width, height) => ['image/gif', 'image/svg+xml'].includes(type) || (type === 'image/png' && Math.max(width, height) <= FULL);
const seeThrough = type => ['image/png', 'image/webp', 'image/gif', 'image/svg+xml'].includes(type);

async function draw(picture, size, clear) {
  const canvas = document.createElement('canvas');
  canvas.width = size.width;
  canvas.height = size.height;
  const pen = canvas.getContext('2d');
  pen.imageSmoothingQuality = 'high';
  pen.drawImage(picture, 0, 0, size.width, size.height);
  const save = (type, quality) => new Promise((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('No image')), type, quality));
  // 비치는 곳이 있을 수 있으면 WebP(못 만드는 브라우저는 PNG를 돌려준다), 아니면 JPEG
  return clear ? save('image/webp', .9) : save('image/jpeg', .85);
}
async function prepare(file) {
  const url = URL.createObjectURL(file), picture = new Image();
  try {
    picture.src = url;
    try { await picture.decode(); } catch { throw Object.assign(new Error('Unreadable image'), {code:'unreadable'}); }
    const width = picture.naturalWidth || 300, height = picture.naturalHeight || 150, clear = seeThrough(file.type);
    const keep = keepsFile(file.type, width, height), size = keep ? {width, height} : fitWithin(width, height, FULL);
    const full = keep ? file : await draw(picture, size, clear);
    const small = Math.max(width, height) > SMALL ? await draw(picture, fitWithin(width, height, SMALL), clear) : null;
    return {full, small, ...size};
  } finally { URL.revokeObjectURL(url); }
}
// 목록에 보일 작은 그림. 이미지가 아니거나, 이미 작거나, 이 브라우저가 못 여는 것이면 null
export async function shrink(file, most = SMALL) {
  if (!isImageFile(file)) return null;
  const url = URL.createObjectURL(file), picture = new Image();
  try {
    picture.src = url;
    await picture.decode();
    const {naturalWidth:width, naturalHeight:height} = picture;
    return Math.max(width, height) > most ? await draw(picture, fitWithin(width, height, most), seeThrough(file.type)) : null;
  } catch { return null; } finally { URL.revokeObjectURL(url); }
}
const extension = type => ({'image/jpeg':'jpg', 'image/svg+xml':'svg'})[type] ?? type.split('/')[1];

export const imageProblem = error => error?.code === 'unreadable' ? '이 브라우저가 열지 못하는 이미지예요. JPG나 PNG로 넣어 주세요.' : '이미지를 올리지 못했어요. 다시 넣어 주세요.';

export function createImages(client, owner) {
  const known = new Map(), links = new Map(); // 번호 → 줄, 파일 자리 → 주소
  const remember = rows => { for (const row of rows) if (row) known.set(row.id, row); };
  const pathOf = (id, small) => { const row = known.get(id); return (small && row?.small_path) || row?.file_path || null; };
  const linkOf = path => { const link = links.get(path); return link?.until > Date.now() ? link.url : null; };

  // 한 장: 파일을 올리고 표에 적는다. 돌려주는 값은 images의 한 줄
  async function add(file) {
    const {full, small, width, height} = await prepare(file), id = crypto.randomUUID(), bucket = client.storage.from(imageBucket);
    const row = {id, file_path:`${owner}/${id}.${extension(full.type)}`, small_path:small && `${owner}/${id}.small.${extension(small.type)}`, file_type:full.type, width, height};
    for (const done of await Promise.all([bucket.upload(row.file_path, full, {contentType:full.type}), small && bucket.upload(row.small_path, small, {contentType:small.type})])) if (done?.error) throw done.error;
    const {error} = await client.from('images').insert(row);
    if (error) throw error;
    remember([row]);
    return row;
  }
  // 최근에 넣은 것부터
  async function list(from, size) {
    const {data, error} = await client.from('images').select(columns).not('file_path', 'is', null).order('created_at', {ascending:false}).order('id').range(from, from + size - 1);
    if (error) throw error;
    remember(data);
    return data;
  }
  const inHundreds = async (items, run) => { for (let i = 0; i < items.length; i += 100) await run(items.slice(i, i + 100)); };

  // root 안의 이미지에 주소를 넣는다. 이미 아는 것은 바로 넣어서 글을 쓰는 동안 깜빡이지 않는다. 못 찾은 이미지는 onMissing(img)
  function put(node, small) {
    const row = known.get(node.dataset.image), url = row && linkOf(pathOf(row.id, small));
    if (!url) return false;
    if (row.width) { node.width = row.width; node.height = row.height; }
    node.dataset.type = row.file_type;
    node.src = url;
    return true;
  }
  async function show(root, {small = false, onMissing} = {}) {
    const wanted = [...root.querySelectorAll('img[data-image]:not([src])')].filter(node => !put(node, small));
    if (!wanted.length) return;
    try {
      await inHundreds([...new Set(wanted.map(node => node.dataset.image))].filter(id => !known.has(id)), async ids => {
        const {data, error} = await client.from('images').select(columns).in('id', ids);
        if (error) throw error;
        remember(data);
      });
      await inHundreds([...new Set(wanted.map(node => pathOf(node.dataset.image, small)))].filter(path => path && !linkOf(path)), async paths => {
        const {data, error} = await client.storage.from(imageBucket).createSignedUrls(paths, 3600);
        if (error) throw error;
        for (const {path, signedUrl} of data) if (signedUrl) links.set(path, {url:signedUrl, until:Date.now() + LINK_MS});
      });
    } catch { /* 아래에서 못 찾은 것으로 알린다 */ }
    for (const node of wanted) if (node.isConnected && !node.hasAttribute('src') && !put(node, small)) onMissing?.(node);
  }
  return {add, list, remember, show};
}

// 새 이미지를 고르는 버튼. 휴대폰에서는 사진 보관함과 카메라가 뜬다.
export function filePick(label, onFiles) {
  const node = document.createElement('label'), input = document.createElement('input'), words = document.createElement('span');
  node.className = 'image-add';
  input.type = 'file';
  input.accept = 'image/*';
  input.multiple = true;
  words.textContent = label;
  input.addEventListener('change', () => { const files = [...input.files].filter(isImageFile); input.value = ''; if (files.length) onFiles(files); });
  node.append(input, words);
  return node;
}
