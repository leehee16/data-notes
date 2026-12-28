// 사용자 배지: 이름 앞에 붙는 작은 그림. 누구의 것인지는 blog_writers.badge에 그림 이름으로 적고, 빈칸이면 이름만 보인다.
// 새 배지는 여기에 그림을 하나 더하고 그 이름을 표에 적는다. 두 화면에서 색이 같다. 모양은 badges.css.
import { brandStrokes } from './brand-symbol.js';

const ground = color => `<rect x=".8" y=".8" width="22.4" height="22.4" rx="6.6" fill="${color}"/>`;
const badges = {
  // 로고 ㅇㅎㅈ(토비 얼굴)
  toby:ground('#3c7d66') + `<g transform="translate(12 12.2) scale(.34) translate(-131.2 -539)" fill="#fff" stroke="#fff" stroke-width=".5">${brandStrokes}</g>`,
  // 홈 말풍선의 물결
  wave:ground('#d97757') + '<path d="M4.6 12c1.25 -4.6 2.45 -4.6 3.7 0s2.45 4.6 3.7 0 2.45 -4.6 3.7 0 2.45 4.6 3.7 0" fill="none" stroke="#fff" stroke-width="2.9" stroke-linecap="round" stroke-linejoin="round"/>',
};
export const badgeBox = '0 0 24 24';
export const badgeDrawing = name => Object.hasOwn(badges, name ?? '') ? badges[name] : '';

// 배지와 이름을 담은 요소. 공개 화면의 React는 app/WriterName.jsx
export function writerName(name, badge, tag = 'span') {
  const node = document.createElement(tag), drawing = badgeDrawing(badge);
  if (drawing) node.innerHTML = `<svg class="writer-badge" viewBox="${badgeBox}" aria-hidden="true" focusable="false">${drawing}</svg>`;
  node.append(name);
  return node;
}
