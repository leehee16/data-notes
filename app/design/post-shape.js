// 그림이 없는 글의 카드에 들어갈 도형. 저장하지 않고 글 번호로 정해서, 같은 글은 늘 같은 도형이다.
// 글에 표지를 넣으면 이 도형 대신 그 그림이 보인다. 그리는 법은 표지와 같다: 정사각형, 위쪽 절반은 바탕색만.
const paints = [ // 바탕, 진한 색, 강조, 밝은 색
  ['#ffd35c', '#1b4b43', '#e5552d', '#fff3c4'], ['#8fe3b6', '#1b6b4c', '#ff7043', '#ffffff'], ['#e6aef0', '#5a1873', '#e5552d', '#ffffff'], ['#8db4ff', '#1f3fbf', '#ffd35c', '#ffffff'],
  ['#ffb36b', '#8a2f0a', '#fff1dc', '#c63f0c'], ['#ffa8c3', '#ad1c57', '#ffffff', '#ff6d9d'], ['#d0e37b', '#4b6a0b', '#7d9c22', '#fbffe0'], ['#84d9ee', '#0a4f69', '#ff7a59', '#ffffff'],
];
const box = (x, y, w, h, fill, round = 0) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${round}" fill="${fill}"/>`;
const dot = (x, y, r, fill) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}"/>`;
const path = (d, fill) => `<path d="${d}" fill="${fill}"/>`;
const pictures = [
  // 언덕과 해
  (a, b, c) => dot(74, 60, 9, b) + path('M0 100V84Q22 62 46 82T100 76V100Z', c) + path('M0 100V92Q30 74 58 90T100 86V100Z', a),
  // 겹친 원
  (a, b, c) => dot(34, 76, 21, a) + dot(66, 76, 21, b) + path('M50 62.4A21 21 0 0 1 50 89.6A21 21 0 0 1 50 62.4Z', c),
  // 계단과 공
  (a, b, c) => [84, 74, 64, 54].map((y, i) => box(8 + i * 18, y, 18, 100 - y, a)).join('') + dot(17, 77, 5.4, b) + dot(35, 67, 5.4, c) + dot(53, 57, 5.4, b),
  // 물결
  (a, b, c) => [a, b, c].map((color, i) => `<path d="M-4 ${60 + i * 13}q13 -11 27 0t27 0t27 0t27 0" fill="none" stroke="${color}" stroke-width="6.4" stroke-linecap="round"/>`).join(''),
  // 반원
  (a, b, c) => [a, b, c, a].map((color, i) => path(`M${i * 25} ${i % 2 ? 100 : 78}a12.5 12.5 0 0 1 25 0Z`, color)).join('') + [b, c, a, b].map((color, i) => path(`M${i * 25} ${i % 2 ? 78 : 56}a12.5 12.5 0 0 0 25 0Z`, color)).join(''),
  // 창과 문
  (a, b, c) => box(12, 52, 32, 42, a, 3) + box(50, 52, 38, 19, c, 3) + path('M50 94A19 19 0 0 1 88 94Z', b) + dot(28, 66, 7, b),
];
const number = id => [...String(id)].reduce((sum, letter) => (sum * 31 + letter.codePointAt(0)) % 9973, 7);

export const shapeType = 'image/svg+xml';
export function shapeOf(id) {
  const n = number(id), [ground, ...colors] = paints[n % paints.length];
  return `data:${shapeType},` + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="1000" height="1000">${box(0, 0, 100, 100, ground)}${pictures[Math.floor(n / paints.length) % pictures.length](...colors)}</svg>`);
}
