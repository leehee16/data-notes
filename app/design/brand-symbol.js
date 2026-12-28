// ehojin_white.svg, supplied by the owner. Keep the original drawing order and coordinates.
const strokes = [
  ['lower', 'M135.28,543.31c1.24,1.05,1.12,2.81-.09,3.81-.4.33-.77.39-1.13.57-.62.32-.9.61-.88.75.07.36,1.39,1.4,1.7,1.71,1.2,1.22,3.68,3.64,3.74,5.39.07,2.15-2.79,2.18-4.08,1.06-.45-.4-1.08-1.02-1.52-1.44-.54-.5-.97-1.05-1.45-1.52-.21-.21-1.56-1.52-1.67-1.54-.24-.04-1.28,1.47-1.56,1.73-.42.38-.32.27-.66.59-.49.45-3.12,2.03-3.85,2.37-.65.31-2.13.98-2.78,1.01s-1.76-.43-2.17-.99c-.09-.13-.12-.13-.17-.23-.04-.09-.09-.21-.11-.28-.33-1.14.15-2.48,1.19-3.05s2.24-.83,3.2-1.54c.4-.3.72-.57,1.21-1l1.97-1.96-1.27-.98c-.32-.25-.6-.54-.82-.87-.11-.17-.22-.36-.35-.65-.03-.07-.14-.28-.19-.41-.13-.37-.07-1.11.09-1.47.07-.14.63-.81.76-.92.57-.47,3.68-1.04,4.55-1.15,1.84-.23,4.82-.26,6.31,1Z'],
  ['eye', 'M117.87,541.85c-.17.17-.24.34-.49.53-1.32,1.04-3.74,1.83-5.36,1.31-.31-.1-1.52-.8-1.73-1-1.22-1.18-2.49-4.15-2.57-5.88-.09-1.94,1.46-4.92,3.27-5.77s6.2-.78,7.66.87c2.22,2.52,1.51,7.71-.78,9.93Z'],
  ['upper', 'M145.1,522.04c1,.64,1.58,2.71,2.1,3.77.13.26.74,1.43.89,1.54.31.22,1.03-.02,1.46,0,1.52.05,3.79.76,4.2,2.41.58,2.3-1.06,3.78-3.32,3.32-3.26-.67-4.97-1.34-8.46-1.06-1.36.11-3.38.73-4.46-.49-2.09-2.37,1.37-4.98,3.73-4.56-.46-1.27-.15-2.96.59-4.19.02-.03.38-.52.41-.54.46-.44,1.19-.59,1.38-.59.4,0,1.13.19,1.47.4Z'],
  ['eye', 'M147.33,533.21c2.72,1.17,4.42,4.75,3.31,7.65-1.89,4.92-10.62,2.93-11.2-2.15-.31-2.72.77-5.07,3.55-5.79,1.68-.43,2.74-.4,4.34.29Z']
];
// 로고 획만. 배지(badges.js)와 파비콘이 쓴다. 자리는 viewBox 106 520 49 38 안.
export const brandStrokes = strokes.map(([, d]) => `<path d="${d}"/>`).join('');
const paths = strokes.map(([part, d]) => {
  const path = `<path data-part="${part}" d="${d}"/>`;
  return part === 'eye' ? `<g class="brand-eye-position">${path}</g>` : path;
}).join('');

export function brandSymbol({size = 32, motion = 'static', trackPointer = false, label = ''} = {}) {
  const width = Number.isFinite(size) && size > 0 ? size : 32;
  const name = String(label).trim().replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
  const semantics = name ? `role="img" aria-label="${name}"` : 'aria-hidden="true"';
  const mode = ['blink', 'repeat'].includes(motion) ? motion : 'static';
  const face = trackPointer === true ? `<g class="brand-face">${paths}</g>` : paths;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" class="brand-symbol" viewBox="106 520 49 38" width="${width}" height="${width * 38 / 49}" fill="#fff" focusable="false" ${semantics} data-motion="${mode}"${trackPointer === true ? ' data-gaze="pointer"' : ''}>${face}</svg>`;
  return trackPointer === true ? `<span class="brand-stage">${svg}</span>` : svg;
}

export function brandFavicon() {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="104 513 53 53" width="32" height="32">
    <style>
      path { fill: #10100f; }
      @media (prefers-color-scheme: dark) { path { fill: #fff; } }
    </style>
    ${brandStrokes}
  </svg>`;
}
