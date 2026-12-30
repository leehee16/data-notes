// 코멘트 자리와 질문 칸의 규칙. 화면 없이 셈만 한다(Node 테스트로 확인).
// 문단을 나누고 자리를 이어받는 규칙은 DB 트리거(blog.sync_paragraphs)에 있고, 여기는 화면에 그릴 자리만 찾는다.
import { blockLabel } from './blocks.js';
import { unlinked } from './post-link.js';
import { namedRefs } from './entity-ref.js';

const CONTEXT = 32;

// ```ask 이름 → {name, question}. 이름이 없는 상자는 보통 코드 상자다.
export function askBlock(content) {
  const [first, ...rest] = content.split('\n');
  const name = askName(first.replace(/^```/, ''));
  if (!first.startsWith('```') || !name) return null;
  if (/^\s{0,3}```\s*$/.test(rest.at(-1) ?? '')) rest.pop();
  return {name, question:rest.join('\n').trim()};
}
export const askName = info => /^ask +(\S+)/.exec(info ?? '')?.[1] ?? null;

// 이름은 답이 따라다니는 열쇠라, 지운 칸의 이름이 다시 쓰이지 않게 순번 대신 아무 글자나 붙인다.
export const newAskName = (random = Math.random) => '질문-' + Math.floor(random() * 36 ** 5).toString(36).padStart(5, '0');

const letters = text => [...text];

// 고른 자리(start~end)를 저장할 모양으로. 양 끝 빈칸은 뺀다. 빈칸만 골랐으면 null.
export function anchorAt(text, start, end) {
  const picked = text.slice(start, end);
  const quote = picked.trim();
  if (!quote) return null;
  const from = start + picked.indexOf(quote);
  return {quote, before_text:letters(text.slice(0, from).trimStart()).slice(-CONTEXT).join(''),
    after_text:letters(text.slice(from + quote.length).trimEnd()).slice(0, CONTEXT).join('')};
}

const sameEnd = (a, b) => { let n = 0; while (n < a.length && n < b.length && a.at(-1 - n) === b.at(-1 - n)) n++; return n; };
const sameStart = (a, b) => { let n = 0; while (n < a.length && n < b.length && a[n] === b[n]) n++; return n; };

// 문구가 지금 글 어디에 있는지. 같은 문구가 여럿이면 앞뒤 글자가 가장 길게 맞는 곳, 없으면 -1.
export function findQuote(text, {quote, before_text:before = '', after_text:after = ''}) {
  if (!quote) return -1;
  let best = -1, bestScore = -1;
  for (let at = text.indexOf(quote); at !== -1; at = text.indexOf(quote, at + 1)) {
    const score = sameEnd(text.slice(0, at), before) + sameStart(text.slice(at + quote.length), after);
    if (score > bestScore) { best = at; bestScore = score; }
  }
  return best;
}

// 코멘트마다 그 답글을 replies에 단다. 답글은 한 단계뿐이고, 둘 다 받은 순서대로다.
export function threads(comments) {
  const roots = comments.filter(comment => !comment.reply_to);
  for (const root of roots) root.replies = comments.filter(comment => comment.reply_to === root.id);
  return roots;
}

// 코멘트 카드를 제 높이에 두되 서로 겹치면 아래로 민다. cards = [{top, height}] (위에서부터)
export function stackCards(cards, gap = 10) {
  let floor = 0;
  return cards.map(({top, height}) => {
    const y = Math.max(top, floor);
    floor = y + height + gap;
    return y;
  });
}

const part = (options, value) => new Intl.DateTimeFormat('ko-KR', {timeZone:'Asia/Seoul', ...options}).format(value);
// 12월 24일 09:12. 올해가 아니면 앞에 해를 붙인다.
export function stamp(value, now = new Date()) {
  const date = new Date(value);
  const year = part({year:'numeric'}, date);
  return (year === part({year:'numeric'}, now) ? '' : year + ' ') + part({month:'long', day:'numeric'}, date) + ' ' +
    part({hour:'2-digit', minute:'2-digit', hourCycle:'h23'}, date);
}

// 목록에 한 줄로 보일 글자: 마크다운 기호를 뺀다(DB의 blog.plain과 같은 규칙).
export const plain = content => namedRefs(unlinked(content)
  .replace(/\[([^\][]*)\]\([^()\s]*\)/g, '$1').replace(/==([^=`\s]|[^=`\s][^=`\n]*[^=`\s])==/g, '$1').replace(/\*\*|~~|`/g, '').replace(/\*(\S|\S[^*\n]*\S)\*/g, '$1')
  .replace(/^(#{1,6}|>|[-*+]|\d+\.)\s+/gm, ''));
// 표는 칸 글자만 이어서, 글 속 요소는 '표 · 제목'으로 보인다.
export const brief = content => namedRefs(blockLabel(content) ?? (/^\s*\|/.test(content)
  ? plain(content.split('\n').filter(line => !/^[\s|:-]+$/.test(line)).join(' ')).replace(/[\s|]+/g, ' ').trim()
  : plain(content.replace(/^```.*$/gm, '')).trim()));

// 남길 때의 버전이 지금 버전보다 앞이면 그때 글 보기 대상이다.
export function oldVersionId(versions, comment) {
  const at = versions.indexOf(comment?.draft_version_id);
  return at >= 0 && at < versions.length - 1 ? versions[at] : null;
}
