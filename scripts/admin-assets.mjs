import { appendFile, cp, mkdir, readFile } from 'node:fs/promises';
import { build } from 'esbuild';
const dest = 'public/admin-assets';
await mkdir(dest, {recursive: true});
for (const name of ['auth-session.js', 'face-login.js', 'editor.js', 'recovery.js', 'google-callback.js', 'workspace.js', 'dashboard-layout.js', 'compose.js', 'draft-editor.js', 'draft-manager.js', 'draft-taxonomy.js', 'workspace.css', 'quota-card.js', 'collection-monitor.js', 'collection-flow.js', 'pipeline-monitor.js', 'activity-tracker.js', 'record-garden.js', 'parcel-tracker.js', 'timeline.js', 'timeline-events.js', 'items.js', 'items-logic.js', 'home-tiles.js', 'home-manager.js', 'model-collection-source.js', 'collection-sources.js', 'db-monitor.js', 'clipboard.js', 'clipboard-memo.js', 'clipboard-insight.js', 'vendor']) {
  await cp('admin/' + name, dest + '/' + name, {recursive: true});
}
await cp('app/design', dest + '/design', {recursive:true});
await cp('app/theme.css', dest + '/editor.css');

await appendFile(dest + '/editor.css', '\n' + await readFile('admin/markdown-editor.css','utf8'));
await build({entryPoints:['admin/markdown-editor.js'],outfile:dest+'/markdown-editor.js',bundle:true,format:'esm',minify:true,target:'es2020',legalComments:'eof'});
