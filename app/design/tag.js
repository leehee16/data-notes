// 화면에 보이는 태그는 모두 여기서 만든다: '#이름' 알약. 모양은 parts.css의 .ui-tag.
import { el } from './ui.js';

export const tagText = name => '#' + name;
// as: 누르는 태그면 'button'. 고른 것은 aria-pressed="true"로 표시한다.
export function tagMark(name, {as = 'span', className} = {}) {
  const node = el(as, tagText(name), ['ui-tag', className].filter(Boolean).join(' '));
  if (as === 'button') node.type = 'button';
  return node;
}
