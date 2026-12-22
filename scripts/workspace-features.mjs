// admin/features/<폴더>/index.js를 읽어 작업공간 메뉴 순서(order)대로 돌려준다.
// index.js는 다른 파일을 바로 불러오지 않으므로(module은 함수) Node에서도 읽을 수 있다.
import { readdir, stat } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

export const featureGroups = ['모으기', '기록', '살림', '글'];

export async function featureFolders(base = 'admin/features') {
  const result = [];
  for (const folder of (await readdir(base)).sort()) {
    const entry = `${base}/${folder}/index.js`;
    try { await stat(entry); } catch { continue; }
    const feature = (await import(pathToFileURL(entry).href)).default;
    result.push({folder, ...feature});
  }
  return result.sort((a, b) => a.order - b.order || a.folder.localeCompare(b.folder));
}
