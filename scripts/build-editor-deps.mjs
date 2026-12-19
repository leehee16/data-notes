// Rebuilds admin/vendor/editor-deps.js, the browser bundle the admin pages import
// ({ createClient } from Supabase and { MarkdownIt }), plus admin/vendor/LICENSES.txt.
// Run with `npm run vendor:editor-deps`. Versions are pinned here on purpose: change
// them, rebuild, then check the admin editor and login before committing.
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build } from 'esbuild';

const PACKAGES = { '@supabase/supabase-js': '2.120.0', 'markdown-it': '15.0.3' };
const out = process.argv[2] ?? 'admin/vendor';

const work = await mkdtemp(join(tmpdir(), 'editor-deps-'));
try {
  await writeFile(join(work, 'package.json'), JSON.stringify({ private: true }));
  execFileSync('npm', ['install', '--no-audit', '--no-fund', '--ignore-scripts',
    ...Object.entries(PACKAGES).map(([name, version]) => `${name}@${version}`)], { cwd: work, stdio: 'inherit' });
  await writeFile(join(work, 'entry.mjs'),
    "export { createClient } from '@supabase/supabase-js';\nexport { default as MarkdownIt } from 'markdown-it';\n");
  const result = await build({
    entryPoints: [join(work, 'entry.mjs')], bundle: true, format: 'esm', platform: 'browser',
    target: 'es2020', minify: true, legalComments: 'eof', write: false, absWorkingDir: work,
  });
  await writeFile(join(out, 'editor-deps.js'), result.outputFiles[0].contents);

  // Every bundled package's own license text, in the order esbuild met them.
  const meta = await build({
    entryPoints: [join(work, 'entry.mjs')], bundle: true, format: 'esm', platform: 'browser',
    write: false, metafile: true, absWorkingDir: work, logLevel: 'silent',
  });
  const roots = [];
  for (const file of Object.keys(meta.metafile.inputs)) {
    const match = file.match(/node_modules\/((?:@[^/]+\/)?[^/]+)\//);
    if (match && !roots.includes(match[1])) roots.push(match[1]);
  }
  const sections = [];
  for (const name of roots) {
    const dir = join(work, 'node_modules', name);
    const { version } = JSON.parse(await readFile(join(dir, 'package.json'), 'utf8'));
    const license = (await readdir(dir)).find(f => /^licen[cs]e/i.test(f));
    if (!license) throw new Error(`no license file for ${name}`);
    sections.push(`${name} ${version} — ${license}\n${(await readFile(join(dir, license), 'utf8')).trim()}\n`);
  }
  await writeFile(join(out, 'LICENSES.txt'), sections.join('\n\n'));
  console.log(`wrote ${out}/editor-deps.js and ${out}/LICENSES.txt (${roots.length} packages)`);
} finally {
  await rm(work, { recursive: true, force: true });
}
