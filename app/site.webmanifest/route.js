export const dynamic = 'force-static';
export function GET() {
  const root = '/data-notes/';
  return Response.json({id:root,name:'Data Notes',short_name:'Data Notes',lang:'ko',scope:root,start_url:root,display:'standalone',background_color:'#10100f',theme_color:'#10100f',icons:[192,512].map(size=>({src:`${root}install-icon/${size}/`,sizes:`${size}x${size}`,type:'image/png',purpose:'any'}))},{headers:{'Content-Type':'application/manifest+json; charset=utf-8'}});
}
