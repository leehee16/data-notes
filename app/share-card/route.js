import { createElement as h } from 'react';
import { ImageResponse } from 'next/og';

export const dynamic = 'force-static';

export function GET() {
  return new ImageResponse(
    h('div', {
      style: {
        width: '100%', height: '100%', display: 'flex', flexDirection: 'column',
        justifyContent: 'center', padding: 104, background: '#111111', color: '#f4f2ee',
      },
    },
      h('div', { style: { display: 'flex', fontSize: 28, letterSpacing: 8, color: '#c9ff52' } }, 'DATA / FIELD NOTES'),
      h('div', { style: { display: 'flex', marginTop: 36, fontSize: 114, fontWeight: 700, lineHeight: 1 } }, 'Data Notes'),
      h('div', { style: { display: 'flex', width: 152, height: 8, marginTop: 46, background: '#c9ff52' } }),
    ),
    { width: 1200, height: 630 },
  );
}
