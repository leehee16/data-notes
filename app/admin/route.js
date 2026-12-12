import { readFile } from 'node:fs/promises';
import { Liquid } from 'liquidjs';
import { publicSettings,publicationSettings } from '../../lib/settings';

export const dynamic='force-dynamic';
export async function GET(){
  const site={blog_admin:await publicSettings(), next_app:true, preview_publication:Boolean(await publicationSettings())};
  const template=await readFile(process.cwd()+'/admin/index.html','utf8');
  const engine=new Liquid();
  engine.registerFilter('relative_url',p=>'/data-notes'+p.replace(/^\/admin\/(editor\.js|recovery\.js|editor\.css)$/,'/admin-assets/$1'));
  const markup=await engine.parseAndRender(template.replace(/^---[\s\S]*?---\s*/,''),{site});
  return new Response(markup,{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex'}});
}
