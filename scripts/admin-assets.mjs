import { appendFile, cp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { build } from 'esbuild';
import { featureFolders } from './workspace-features.mjs';
const dest = 'public/admin-assets';
await rm(dest, {recursive: true, force: true});
await mkdir(dest, {recursive: true});
// admin/ 아래 파일은 모두 그대로 복사한다. 새 파일을 만들어도 이 목록을 고칠 필요가 없다.
// 제외: 서버가 읽는 로그인 HTML, 따로 묶는 편집기 파일, 아래에서 합쳐 만드는 작업공간 CSS.
const skip = new Set(['index.html', 'markdown-editor.js', 'markdown-editor.css', 'workspace.css']);
await cp('admin', dest, {recursive: true, filter: source => {
  const name = source.replace(/\\/g, '/').replace(/^admin\/?/, '');
  return !skip.has(name) && !(name.startsWith('features/') && name.endsWith('.css'));
}});
await cp('app/design', dest + '/design', {recursive:true});
// editor.css = 글꼴(아래에서 복사하는 Pretendard) + app/theme.css. Next 화면은 app/layout.jsx가 같은 글꼴 주소를 불러온다.
const {version} = JSON.parse(await readFile('node_modules/pretendard/package.json', 'utf8'));
await writeFile(dest + '/editor.css', `@import url('/admin-assets/vendor/pretendard-${version}/pretendard.css');\n` + await readFile('app/theme.css', 'utf8'));

// 작업공간 기능: admin/features/<폴더>/index.js를 메뉴 순서대로 모아 registry.js와 workspace.css를 만든다.
const features = await featureFolders();
await writeFile(dest + '/features/registry.js',
  features.map((f, i) => `import f${i} from './${f.folder}/index.js';`).join('\n') +
  `\nexport default [${features.map((f, i) => 'f' + i).join(', ')}];\n`);
let css = await readFile('admin/workspace.css', 'utf8');
for (const f of features) {
  for (const name of (await readdir('admin/features/' + f.folder)).filter(n => n.endsWith('.css')).sort()) {
    css += `\n/* features/${f.folder}/${name} */\n` + await readFile(`admin/features/${f.folder}/${name}`, 'utf8');
  }
}
await writeFile(dest + '/workspace.css', css);

await appendFile(dest + '/editor.css', '\n' + await readFile('admin/markdown-editor.css','utf8'));
await build({entryPoints:['admin/markdown-editor.js'],outfile:dest+'/markdown-editor.js',bundle:true,format:'esm',minify:true,target:'es2020',legalComments:'eof'});

// 수식(KaTeX): 다른 서버에서 받지 않고 여기서 내준다. 글에 수식이 있을 때만 불러온다. 글꼴은 woff2만 둔다.
const katex = 'node_modules/katex/', tex = dest + '/vendor/katex/';
await mkdir(tex + 'fonts', {recursive:true});
await build({stdin:{contents:"export { default } from 'katex';", resolveDir:'.'},outfile:tex+'katex.js',bundle:true,format:'esm',minify:true,target:'es2020',legalComments:'eof'});
await writeFile(tex + 'katex.css', (await readFile(katex + 'dist/katex-swap.min.css', 'utf8')).replace(/,url\([^)]*\.(?:woff|ttf)\) ?format\("[^"]*"\)/g, ''));
for (const name of (await readdir(katex + 'dist/fonts')).filter(n => n.endsWith('.woff2'))) await cp(katex + 'dist/fonts/' + name, tex + 'fonts/' + name);
await cp(katex + 'LICENSE', tex + 'LICENSE');

// 순서도(Mermaid): 수식처럼 여기서 내주고, 글에 그림이 있을 때만 불러온다. 그림 종류마다 조각이 나뉘어 필요한 것만 받는다.
const flow = dest + '/vendor/mermaid';
await build({entryPoints:{mermaid:'node_modules/mermaid/dist/mermaid.core.mjs'},outdir:flow,bundle:true,splitting:true,format:'esm',minify:true,target:'es2022',legalComments:'eof'});
await cp('node_modules/mermaid/LICENSE', flow + '/LICENSE');

// 글꼴(Pretendard): 페이지에 있는 글자가 든 조각만 받는다.
// 주소에 버전이 있어 브라우저가 오래 저장해 둔다(next.config.mjs).
const pretendard = 'node_modules/pretendard/dist/web/variable/', font = dest + '/vendor/pretendard-' + version + '/';
await cp(pretendard + 'woff2-dynamic-subset', font + 'woff2-dynamic-subset', {recursive:true});
await cp(pretendard + 'pretendardvariable-dynamic-subset.css', font + 'pretendard.css');
await cp('node_modules/pretendard/dist/LICENSE.txt', font + 'LICENSE.txt');
