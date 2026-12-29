// 속성과 기록에 붙이는 파일. 확장자를 가리지 않는다. 파일은 비공개 버킷 files에, 목록은 표 life.file(한 줄 = 파일 하나)에 둔다.
// 화면에는 chips(파일들)를 그려 두고 show(그린 곳)를 부르면 잠깐 쓰는 주소(1시간)를 넣는다. 모양은 features/things/things.css
import {fileSize} from './features/clipboard/clipboard-files.js';
import {shrink} from './images.js';

export const fileBucket = 'files', MAX_BYTES = 50 * 1024 * 1024;
const LINK_MS = 50 * 60 * 1000;
const PICTURE = /^image\/(png|jpeg|gif|webp|bmp|svg\+xml|avif)$/, OPENS = /^(application\/pdf|text\/plain|audio\/|video\/)/;
export const nameText = file => file.name.normalize('NFC').slice(-200) || '파일';
export const extensionOf = name => /\.([A-Za-z0-9]{1,10})$/.exec(name)?.[1].toLowerCase() ?? '';
// 작은 그림으로 보일 파일의 자리. 브라우저가 못 여는 이미지는 없다
const shotPath = file => file.small_path ?? (PICTURE.test(file.file_type) ? file.file_path : null);

export function createFiles(client) {
  const links = new Map(); // 파일 자리 → {url, until}
  const linkOf = path => { const link = links.get(path); return link?.until > Date.now() ? link.url : null; };
  const bucket = () => client.storage.from(fileBucket);
  // 브라우저가 열 수 있으면 새 탭에서 열고, 아니면 올릴 때의 이름으로 내려받는다
  const address = file => { const url = linkOf(file.file_path); return url && (PICTURE.test(file.file_type) || OPENS.test(file.file_type) ? url : `${url}&download=${encodeURIComponent(file.name)}`); };

  // 하나를 올리고 표에 적는다. 돌려주는 값은 life.file의 한 줄
  async function add(file) {
    const {data:{session}} = await client.auth.getSession(), id = crypto.randomUUID(), name = nameText(file), extension = extensionOf(name), small = await shrink(file);
    const row = {id, name, file_type:file.type || 'application/octet-stream', file_size:file.size, file_path:`${session.user.id}/${id}${extension && '.' + extension}`,
      small_path:small && `${session.user.id}/${id}.small.${small.type === 'image/webp' ? 'webp' : small.type === 'image/png' ? 'png' : 'jpg'}`};
    for (const done of await Promise.all([bucket().upload(row.file_path, file, {contentType:row.file_type}), small && bucket().upload(row.small_path, small, {contentType:small.type})])) if (done?.error) throw done.error;
    const {error} = await client.schema('life').from('file').insert(row);
    if (error) throw error;
    return row;
  }
  async function sign(files) {
    const paths = [...new Set(files.flatMap(file => [file.file_path, shotPath(file)]))].filter(path => path && !linkOf(path));
    for (let i = 0; i < paths.length; i += 100) {
      const {data, error} = await bucket().createSignedUrls(paths.slice(i, i + 100), 3600);
      if (error) throw error;
      for (const {path, signedUrl} of data) if (signedUrl) links.set(path, {url:signedUrl, until:Date.now() + LINK_MS});
    }
  }
  const shown = new WeakMap(); // 그린 것 → 파일
  function chip(file) {
    const node = document.createElement('a');
    face(node, file, shotPath(file) && document.createElement('img'));
    Object.assign(node, {target:'_blank', rel:'noopener'});
    node.addEventListener('click', event => {
      if (address(file)) { node.href = address(file); return; }
      event.preventDefault(); // 주소가 아직 없거나 오래됐다
      const tab = window.open('', '_blank');
      sign([file]).then(() => { if (tab) tab.location = address(file); }, () => tab?.close());
    });
    shown.set(node, file);
    return node;
  }
  async function show(root) {
    const nodes = [...root.querySelectorAll('.file-chip')].filter(node => shown.has(node));
    if (!nodes.length) return;
    await sign(nodes.map(node => shown.get(node))).catch(() => {}); // 그림이 안 떠도 누르면 다시 받는다
    for (const node of nodes) {
      const file = shown.get(node), picture = node.querySelector('img'), url = address(file);
      if (url) node.href = url;
      if (picture && !picture.hasAttribute('src') && linkOf(shotPath(file))) picture.src = linkOf(shotPath(file));
    }
  }
  return {add, show, chips:files => row(files.map(chip))};
}

function row(nodes) {
  const node = document.createElement('div');
  node.className = 'file-chips';
  node.append(...nodes);
  return node;
}
// 이미지는 작은 그림, 나머지는 확장자와 이름과 크기
function face(node, {name, file_size:bytes}, picture) {
  const part = (tag, text) => { const one = document.createElement(tag); one.textContent = text; return one; };
  node.className = 'file-chip';
  node.title = name;
  if (picture) { picture.alt = name; node.dataset.picture = ''; node.append(picture); return; }
  node.append(part('span', extensionOf(name).toUpperCase() || '파일'), part('b', name), part('small', fileSize(bytes)));
}
// 저장하기 전에 고른 것. 그림은 이 브라우저에서 바로 보인다
const local = new WeakMap();
export function heldChips(files) {
  return row(files.map(file => {
    const node = document.createElement('span'), picture = PICTURE.test(file.type) && document.createElement('img');
    if (picture) { if (!local.has(file)) local.set(file, URL.createObjectURL(file)); picture.src = local.get(file); }
    face(node, {name:nameText(file), file_size:file.size}, picture);
    return node;
  }));
}

// 파일을 고르는 클립. 휴대폰에서는 사진 보관함, 카메라, 파일이 뜬다. onFiles(파일들), onBig(50MB를 넘는 파일들)
export function clip(onFiles, onBig) {
  const node = document.createElement('label'), input = document.createElement('input');
  node.className = 'file-clip';
  node.title = '파일 넣기';
  node.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m20 11-8.500 8.500a5 5 0 0 1-7-7L13 4a3.400 3.400 0 0 1 4.800 4.800l-8.500 8.500a1.700 1.700 0 0 1-2.400-2.400L14.500 7.200"/></svg>';
  Object.assign(input, {type:'file', multiple:true});
  input.setAttribute('aria-label', '파일 넣기');
  input.addEventListener('change', () => {
    const files = [...input.files], fits = files.filter(file => file.size <= MAX_BYTES);
    input.value = '';
    if (fits.length < files.length) onBig?.(files.filter(file => !fits.includes(file)));
    if (fits.length) onFiles(fits);
  });
  node.append(input);
  return node;
}
