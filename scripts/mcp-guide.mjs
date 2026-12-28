// MCP 도구 get_writing_guide가 내주는 글 쓰는 법을 docs/agent-writing.md에서 옮긴다. 원본은 문서 하나다.
// 문서의 문법을 고치면 `node scripts/mcp-guide.mjs`를 돌리고 함수 mcp를 다시 올린다. 안 돌리면 tests/mcp.test.mjs가 알려 준다.
import { readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

const source = new URL('../docs/agent-writing.md', import.meta.url), made = new URL('../_supabase/functions/mcp/guide.ts', import.meta.url);
export async function guideFile() {
  const from = (await readFile(source, 'utf8')).split(/^(?=## )/m).filter(part => /^## (질문 칸|글에 넣는 요소)\n/.test(part));
  if (from.length !== 2) throw new Error('docs/agent-writing.md에 "질문 칸"과 "글에 넣는 요소"가 있어야 한다.');
  // 저장소를 고치는 사람에게만 필요한 문단은 뺀다
  const text = from.join('').split('\n\n').filter(part => !part.startsWith('그리는 규칙은 ')).join('\n\n').replace(" 아래 '이미지 넣기'", '').trim();
  return '// scripts/mcp-guide.mjs가 docs/agent-writing.md에서 만든다. 직접 고치지 않는다.\nexport const guide = ' + JSON.stringify(
    '이미지와 표지는 아직 이 도구로 올리지 못한다. `image`에는 이미 있는 이미지 번호만 쓴다.\n\n' + text) + ';\n';
}
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) await writeFile(made, await guideFile());
