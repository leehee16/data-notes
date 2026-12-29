// admin/의 화면 JS는 public/admin-assets/에 복사만 해서 next build가 읽지 않는다.
// 배포 전에 한 번 묶어 보고 버린다. 문법 오류, 없는 파일, 없는 이름을 불러오면 빌드가 멈춘다.
import { readdir } from 'node:fs/promises';
import { build } from 'esbuild';

const root = 'public/admin-assets/';
const entryPoints = (await readdir(root, {recursive:true}))
  .map(name => name.replaceAll('\\', '/'))
  .filter(name => name.endsWith('.js') && !name.startsWith('vendor/'))
  .map(name => root + name);
await build({entryPoints, bundle:true, write:false, outdir:'unused', format:'esm', target:'es2022', external:['/admin-assets/*'], logLevel:'error'});
