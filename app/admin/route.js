import { renderFaceLogin } from '../../lib/face-login';
import { renderAgentLogin } from '../../lib/agent-login';
import { renderWorkspace } from '../../lib/workspace-shell';
import { siteHeader } from '../../lib/site-header';
import { readFile } from 'node:fs/promises';
import { Liquid } from 'liquidjs';
import { publicSettings } from '../../lib/settings';

import { googleAvailable, callbackForRequest } from '../../lib/google-login';
import { publicSiteOrigin } from '../../lib/public-url';

export const dynamic='force-dynamic';
export async function GET(request){
  const params = new URL(request.url).searchParams;
  const view = params.get('view');
  if (view === 'new') return renderWorkspace('새 글', {compose:true});
  if (view === 'editor') return renderWorkspace('글 관리');
  if (params.get('method') === 'code') return renderAgentLogin(await publicSettings());
  const site={blog_admin:await publicSettings(), next_app:true, header_html:siteHeader('로그인')};
  // Recovery mail returns to this app's admin page, which handles the implicit recovery hash.
  // The URL must be listed in Supabase Auth Redirect URLs; otherwise Supabase falls back to its Site URL.
  if (site.blog_admin.url === 'https://wdbkbzholdoenplilwni.supabase.co') {
    site.recovery_redirect = publicSiteOrigin() + '/admin/';
  }
  const callback = callbackForRequest(request);
  if (callback && await googleAvailable(site.blog_admin)) {
    site.google_callback = callback;
    if (params.get('method') !== 'legacy') {
      return renderFaceLogin({settings:site.blog_admin,callback,google:params.get('method') === 'google',oneTime:params.get('session') === 'once'});
    }
  }
  const template=await readFile(process.cwd()+'/admin/index.html','utf8');
  const engine=new Liquid();
  engine.registerFilter('relative_url',p=>p.replace(/^\/admin\/(editor\.js|recovery\.js|editor\.css)$/,'/admin-assets/$1'));
  const markup=await engine.parseAndRender(template.replace(/^---[\s\S]*?---\s*/,''),{site});
  return new Response(markup,{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex'}});
}
