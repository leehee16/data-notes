// 글을 쓸 때 고르는 요소 목록: 이름, 언제 쓰는지, 넣을 글, 작은 그림. 그리는 규칙은 blocks.js.
// text: 상자 안에 들어갈 예시. title: 제목을 다는 요소인지. wrap: 고른 글이 있으면 그 글을 상자에 담는지
import { newAskName } from '../../shared/post/comment-logic.js';

const bar = (x, y, w, h, tone, rx = 1.5) => `<rect class="${tone}" x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}"/>`;
const box = (x, y, w, h, tone = 'box') => bar(x, y, w, h, tone, 4);
const words = bar(15, 26, 68, 3, 'dim') + bar(15, 33, 50, 3, 'dim');

export const blockList = [
  {kind:'key', name:'요점', when:'읽고 남길 한 문장', wrap:true, text:'이 글에서 하나만 남긴다면 이 문장.',
    art:bar(8, 9, 84, 2, 'ink') + bar(9, 17, 3, 7, 'ink') + bar(18, 19, 62, 4, 'ink') + bar(8, 28, 84, 1, 'dim') + bar(9, 33, 3, 7, 'ink') + bar(18, 35, 46, 4, 'ink') + bar(8, 45, 84, 1, 'dim')},
  {kind:'note', name:'참고', when:'몰라도 되는 곁가지', wrap:true, text:'더 알아 두면 좋은 것.', art:bar(8, 10, 1, 34, 'dim') + bar(15, 14, 22, 3, 'dim') + words},
  {kind:'warn', name:'주의', when:'모르고 하면 탈 나는 것', wrap:true, text:'조심할 것.', art:box(8.5, 9.5, 83, 35, 'edge warn') + bar(14, 14, 30, 8, 'chip') + words},
  {kind:'schema', name:'구조', when:'표와 칼럼, 이어짐', title:true,
    text:'book: 책 한 권\n- id bigint pk\n- title text: 제목\nloan: 빌린 기록 한 번\n- id bigint pk\n- book_id bigint > book.id: 빌린 책',
    art:box(8, 8, 30, 14) + box(8, 32, 30, 14) + box(62, 20, 30, 14) + '<path class="edge" d="M38 15H50V27H62M38 39H50V27"/>'},
  {kind:'query', name:'쿼리', when:'SQL과 나온 결과', title:true, text:'select title, count(*) as loans\nfrom loan\ngroup by title;\n---\n| title | loans |\n| 바다의 지도 | 12 |\n| 혼자 굽는 빵 | 9 |',
    art:box(8, 7, 84, 17) + bar(13, 11, 20, 3, 'ink') + bar(36, 11, 30, 3, 'dim') + bar(13, 17, 44, 3, 'dim') + bar(8, 30, 84, 1, 'dim') + bar(8, 35, 24, 3, 'dim') + bar(78, 35, 14, 3, 'ink') + bar(8, 43, 30, 3, 'dim') + bar(74, 43, 18, 3, 'ink')},
  {kind:'data', name:'데이터', when:'내 DB에서 읽은 값', title:true, text:'select ordered_at, platform, total_amount\nfrom silver.orders\norder by ordered_at desc\nlimit 5',
    art:'<ellipse class="edge" cx="20" cy="15" rx="12" ry="5"/><path class="edge" d="M8 15V39C8 46 32 46 32 39V15M8 27C8 34 32 34 32 27"/>' + bar(46, 11, 46, 1, 'dim') + [17, 27, 37].map((y, i) => bar(46, y, [20, 26, 18][i], 3, 'dim') + bar(80, y, 12, 3, 'ink')).join('')},
  {kind:'table', name:'표', when:'값을 찾아볼 때', title:true, text:'| 이름 | 수 |\n| 하나 | 10 |\n| 둘 | 20 |',
    art:bar(8, 9, 84, 1, 'dim') + [14, 24, 34, 43].map((y, i) => bar(8, y, [18, 30, 22, 27][i], 3, i ? 'ink' : 'dim') + bar(76 - i * 2, y, 16 + i * 2, 3, i ? 'ink' : 'dim')).join('')},
  {kind:'chart', name:'그래프', when:'크기나 흐름', title:true, text:'| 이름 | 수 |\n| 하나 | 10 |\n| **둘** | 20 |',
    art:'<path class="edge" d="M10 44 26 42 42 38 58 36 74 32 90 31"/><path class="edge strong" d="M10 40 26 30 42 34 58 18 74 22 90 10"/>'},
  {kind:'chart', name:'선 그래프', when:'숫자에 따른 흐름', title:true, text:'x: number\n| 온도 | 녹은 양 |\n| 0 | 12 |\n| 10 | 18 |\n| 40 | 61 |',
    art:'<path class="edge" d="M10 10V45H92"/><path class="edge strong" d="M14 40 30 36 48 27 88 13"/>'},
  {kind:'number', name:'숫자', when:'기억할 숫자 하나', text:'1,204권 | 무엇의 숫자인지 | 덧붙일 말', art:'<text x="8" y="32">412</text>' + bar(8, 40, 44, 3, 'dim')},
  {kind:'math', name:'수식', when:'식 한 줄부터', title:true, text:'평균 = \\frac{x_1 + x_2 + x_3}{3}', art:'<text x="8" y="34">x</text><text x="30" y="34">=</text>' + bar(54, 26, 36, 1.5, 'ink') + bar(60, 15, 24, 5, 'ink') + bar(66, 33, 12, 5, 'ink')},
  {kind:'ask', name:'질문 칸', when:'읽는 자리에서 답 쓰기', wrap:true, text:'어떻게 생각하세요?', art:bar(8, 14, 64, 5, 'ink') + bar(8, 23, 38, 5, 'ink') + bar(8, 43, 84, 1.2, 'dim')},
];

// 넣을 자리. 이미 있는 상자 안이면 그 상자 다음이다(상자 안에 상자를 넣으면 둘 다 깨진다).
export function placeFor(doc, from, to) {
  let at = 0, open = false;
  for (const line of doc.split('\n')) {
    const end = at + line.length;
    if (/^ {0,3}```/.test(line)) {
      if (open && end >= from) return {from:end, to:end};
      if (!open && at >= to) break;
      open = !open;
      if (open && from < at && to > at) return {from:at, to:at};
    }
    at = end + 1;
  }
  return open && from > doc.indexOf('```') ? {from:doc.length, to:doc.length} : {from, to};
}

// 넣을 글과, 넣은 뒤 바꿔 쓰도록 골라 둘 자리. 요소는 혼자 한 문단이어야 해서 앞뒤로 한 줄씩 비운다.
export function insertion({kind, title, wrap, text}, {before, after, selected = ''}, askName = newAskName) {
  const kept = selected.trim(), content = wrap && kept ? kept : text;
  const gap = (side, near) => !side.trim() || near(side, '\n\n') ? '' : near(side, '\n') ? '\n' : '\n\n';
  const head = (wrap || !kept ? '' : selected.trimEnd()), lead = head ? '\n\n' : gap(before, (side, end) => side.endsWith(end));
  const open = head + lead + '```' + kind + (kind === 'ask' ? ' ' + askName() : title ? ' 제목' : '') + '\n';
  return {insert:open + content + '\n```' + (after.trim() ? gap(after, (side, start) => side.startsWith(start)) : '\n\n'), from:open.length, to:open.length + content.length};
}
