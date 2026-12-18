import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {parse} from 'yaml';
import {validatePublication} from '../lib/publication-check.mjs';

// Fixed snapshot of published paths at rollout. Do not infer from post dates,
// front matter, or the latest base branch; new backdated files remain checked.
const legacyPublished = new Set(['2026-12-09-duplicate-events.md']);

export function validateMarkdownPublication(name, source) {
  if (!/^\d{4}-\d{2}-\d{2}-.+\.md$/.test(name)) return [];
  const parts = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(source);
  const failure = code => [{file:name,field:'frontmatter',code,message:code === 'frontmatter_missing'
    ? '글 상단에 YAML 정보가 필요합니다.' : '글 상단 YAML 정보를 확인해 주세요.'}];
  if (!parts) return failure('frontmatter_missing');
  let metadata;
  try { metadata = parse(parts[1]); } catch { return failure('frontmatter_invalid'); }
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) return failure('frontmatter_invalid');
  if (metadata.published === false) return [];
  return validatePublication(metadata,{legacy:legacyPublished.has(name)}).map(error => ({file:name,...error}));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const folder=path.join(process.cwd(),'_posts');
  const failures=[];
  for (const name of (await fs.readdir(folder)).sort()) {
    if (!/^\d{4}-\d{2}-\d{2}-.+\.md$/.test(name)) continue;
    const source=await fs.readFile(path.join(folder,name),'utf8');
    failures.push(...validateMarkdownPublication(name,source));
  }
  if (process.argv.includes('--json')) console.log(JSON.stringify(failures,null,2));
  else if (failures.length) {
    for (const f of failures) console.error(f.file+': '+f.field+' ('+f.code+') '+f.message);
  } else console.log('publication check: ok');
  if (failures.length) process.exitCode=1;
}
