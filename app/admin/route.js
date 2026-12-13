import { siteHeader } from '../../lib/site-header';
import { readFile } from 'node:fs/promises';
import { Liquid } from 'liquidjs';
import { publicSettings,publicationSettings } from '../../lib/settings';

import { googleAvailable, callbackForRequest } from '../../lib/google-login';

export const dynamic='force-dynamic';
export async function GET(request){
  const site={blog_admin:await publicSettings(), next_app:true, header_html:siteHeader('로그인'), preview_publication:Boolean(await publicationSettings())};
  const callback = callbackForRequest(request);
  if (callback && await googleAvailable(site.blog_admin)) {
    site.google_callback = callback;
  }
  const template=await readFile(process.cwd()+'/admin/index.html','utf8');
  const engine=new Liquid();
  engine.registerFilter('relative_url',p=>'/data-notes'+p.replace(/^\/admin\/(editor\.js|recovery\.js|editor\.css)$/,'/admin-assets/$1'));
  const markup=await engine.parseAndRender(template.replace(/^---[\s\S]*?---\s*/,''),{site});
  return new Response(markup,{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex'}});
}
