// 사용자 배지: 이름 앞에 붙는 작은 그림. 누구의 것인지는 account.badge에 그림 이름으로 적고, 빈칸이면 이름만 보인다.
// 새 배지는 여기에 그림을 하나 더하고 그 이름을 표에 적는다. 두 화면에서 색이 같다. 모양은 badges.css.
import { brandStrokes } from './brand-symbol.js';

const ground = color => `<rect x=".8" y=".8" width="22.4" height="22.4" rx="6.6" fill="${color}"/>`;
const badges = {
  // 로고 ㅇㅎㅈ(토비 얼굴)
  toby:ground('#3c7d66') + `<g transform="translate(12 12.2) scale(.34) translate(-131.2 -539)" fill="#fff" stroke="#fff" stroke-width=".5">${brandStrokes}</g>`,
  // 홈 말풍선의 물결
  wave:ground('#d97757') + '<path d="M4.6 12c1.25 -4.6 2.45 -4.6 3.7 0s2.45 4.6 3.7 0 2.45 -4.6 3.7 0 2.45 4.6 3.7 0" fill="none" stroke="#fff" stroke-width="2.9" stroke-linecap="round" stroke-linejoin="round"/>',
  // 뮤즈: 파랑에 물결 두 번
  muse: ground('#0d6ae8') + '<path d="M5.4 14.4a3.3 3.9 0 0 1 6.6 0 3.3 3.9 0 0 1 6.6 0" fill="none" stroke="#fff" stroke-width="2.9" stroke-linecap="round" stroke-linejoin="round"/>',
  // 피클: 초록에 동그라미 넷
  pickle: ground('#0ad84c') + '<g fill="#fff"><circle cx="12" cy="12" r="2"/><circle cx="9" cy="9" r="3.9"/><circle cx="15" cy="9" r="3.9"/><circle cx="9" cy="15" r="3.9"/><circle cx="15" cy="15" r="3.9"/></g>',
  // 닷: 보라에 구름과 나비넥타이
  dot: ground('#7c5cd6') + '<g fill="#fff"><circle cx="12" cy="8" r="3.9"/><circle cx="8" cy="9.4" r="3.1"/><circle cx="16" cy="9.4" r="3.1"/><circle cx="6.9" cy="12.8" r="2.8"/><circle cx="17.1" cy="12.8" r="2.8"/><circle cx="9.4" cy="14.2" r="2.9"/><circle cx="14.6" cy="14.2" r="2.9"/><circle cx="12" cy="11.4" r="4.6"/></g><path d="M12 18.3 8.2 16.2v4.3zM12 18.3l3.8-2.1v4.3z" fill="#fff" stroke="#7c5cd6" stroke-width="2.2" stroke-linejoin="round" paint-order="stroke"/><path d="M12 18.3 8.2 16.2v4.3zM12 18.3l3.8-2.1v4.3z" fill="#fff" stroke="#fff" stroke-width=".8" stroke-linejoin="round"/>',
  // 제미나이: 분홍에 네 갈래 별
  gemini: ground('#d6409f') + '<path d="M12 4 14.2 9.8 20 12 14.2 14.2 12 20 9.8 14.2 4 12 9.8 9.8Z" fill="#fff" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/>',
};
export const badgeBox = '0 0 24 24';
export const badgeDrawing = name => Object.hasOwn(badges, name ?? '') ? badges[name] : '';

const badgeSvg = drawing => `<svg class="writer-badge" viewBox="${badgeBox}" aria-hidden="true" focusable="false">${drawing}</svg>`;

// 배지와 이름을 담은 요소. 공개 화면의 React는 app/WriterName.jsx
export function writerName(name, badge, tag = 'span') {
  const node = document.createElement(tag), drawing = badgeDrawing(badge);
  if (drawing) node.innerHTML = badgeSvg(drawing);
  node.append(name);
  return node;
}

// 이름 자리가 없는 곳의 작성자 표시: 그림만 두고 이름은 읽기 프로그램과 이름표에. 그림이 없으면 이름 첫 글자
export function writerMark(name, badge) {
  const node = document.createElement('span'), drawing = badgeDrawing(badge);
  node.setAttribute('role', 'img');
  node.setAttribute('aria-label', name);
  node.title = name;
  if (drawing) node.innerHTML = badgeSvg(drawing);
  else node.textContent = Array.from(name)[0] ?? '';
  return node;
}
