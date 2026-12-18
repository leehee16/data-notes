import { appendFile, cp, mkdir, readFile } from 'node:fs/promises';
import { build } from 'esbuild';
const dest = 'public/admin-assets';
await mkdir(dest, {recursive: true});
for (const name of ['editor.js', 'recovery.js', 'google-callback.js', 'workspace.js', 'compose.js', 'draft-editor.js', 'publication-form.js', 'draft-manager.js', 'draft-taxonomy.js', 'workspace.css', 'quota-card.js', 'clipboard.js', 'clipboard-memo.js', 'vendor']) {
  await cp('admin/' + name, dest + '/' + name, {recursive: true});
}
await cp('lib/publication-check.mjs', dest + '/publication-check.mjs');
await cp('app/design', dest + '/design', {recursive:true});
await cp('app/theme.css', dest + '/editor.css');

await appendFile(dest + '/editor.css', '\n' + await readFile('admin/markdown-editor.css','utf8'));
await build({entryPoints:['admin/markdown-editor.js'],outfile:dest+'/markdown-editor.js',bundle:true,format:'esm',minify:true,target:'es2020',legalComments:'eof'});
