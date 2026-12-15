import { cp, mkdir } from 'node:fs/promises';
const dest = 'public/admin-assets';
await mkdir(dest, {recursive: true});
for (const name of ['editor.js', 'recovery.js', 'google-callback.js', 'workspace.js', 'workspace.css', 'quota-card.js', 'clipboard.js', 'vendor']) {
  await cp('admin/' + name, dest + '/' + name, {recursive: true});
}
await cp('app/design', dest + '/design', {recursive:true});
await cp('app/theme.css', dest + '/editor.css');
