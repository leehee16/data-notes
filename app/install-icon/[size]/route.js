import {createElement as h} from 'react';
import {ImageResponse} from 'next/og';
import {brandPathData} from '../../design/brand-symbol';
const sizes = ['180','192','512'];
export const dynamic = 'force-static';
export function generateStaticParams() {return sizes.map(size=>({size}));}
export async function GET(_request,{params}) {
  const {size} = await params;
  if (!sizes.includes(size)) return new Response(null,{status:404});
  const px=Number(size), mark=Math.round(px*.65);
  return new ImageResponse(h('div',{style:{width:'100%',height:'100%',display:'flex',alignItems:'center',justifyContent:'center',background:'#10100f'}},h('svg',{viewBox:'106 520 49 38',width:mark,height:Math.round(mark*38/49),fill:'#fff'},...brandPathData().map((d,key)=>h('path',{d,key})))),{width:px,height:px});
}
