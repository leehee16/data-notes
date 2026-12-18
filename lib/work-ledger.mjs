const requestTimeoutMs = 6_000;
const limit = 5;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const active = ['작업 중', '리뷰 확인', '운영 반영 대기'];
const verified = ['리뷰 확인', '운영 확인', '완료'];
const state = options => ({or: options.map(equals => ({property:'단계', select:{equals}}))});
const filter = {
  needsReview: {and: [{property:'다음 담당', select:{equals:'호진'}}, state(active)]},
  recentlyVerified: {and: [{property:'검증 시각', date:{is_not_empty:true}}, state(verified)]},
};
const sort = {needsReview:'단계 변경 시각', recentlyVerified:'검증 시각'};
const relevant = ['이름','작업 ID','단계','다음 담당','단계 변경 시각','리뷰 링크','운영 링크','검증 링크','검증 시각'];

function response(status, data) {
  return Response.json(data, {status, headers: {
    'Cache-Control':'private, no-store, max-age=0',
    'Vary':'Authorization',
    'X-Robots-Tag':'noindex',
    'Referrer-Policy':'no-referrer',
  }});
}

function link(value, notionPage = false) {
  if (typeof value !== 'string' || value.length > 2048) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.username || url.password) return null;
    if (notionPage && !['www.notion.so','app.notion.com','notion.so'].includes(url.hostname)) return null;
    return url.href;
  } catch { return null; }
}
function rich(items, max) {
  return Array.isArray(items) ? items.map(i => typeof i?.plain_text === 'string' ? i.plain_text : '').join('').trim().slice(0,max) : '';
}
function date(value) {
  return typeof value === 'string' && Number.isFinite(Date.parse(value)) ? value : null;
}
function projectRow(row) {
  const p = row.properties ?? {};
  return {
    title:rich(p['이름']?.title, 200),
    jobId:rich(p['작업 ID']?.rich_text, 96),
    stage:p['단계']?.select?.name,
    assignee:p['다음 담당']?.select?.name ?? null,
    changedAt:date(p['단계 변경 시각']?.date?.start),
    verifiedAt:date(p['검증 시각']?.date?.start),
    ledgerUrl:link(row.url, true),
    reviewUrl:link(p['리뷰 링크']?.url),
    productionUrl:link(p['운영 링크']?.url),
    evidenceUrl:link(p['검증 링크']?.url),
  };
}
async function rows({fetcher, dataSource, token, group, signal}) {
  const url = new URL('https://api.notion.com/v1/data_sources/' + dataSource + '/query');
  for (const name of relevant) url.searchParams.append('filter_properties', name);
  const res = await fetcher(url, {
    method:'POST', cache:'no-store', redirect:'error', signal,
    headers:{Authorization:'Bearer ' + token, 'Content-Type':'application/json','Notion-Version':'2026-12-01'},
    body:JSON.stringify({filter:filter[group], sorts:[{property:sort[group],direction:'descending'}], page_size:limit}),
  });
  if (!res.ok) throw new Error('Ledger query failed');
  const data = await res.json();
  if (!Array.isArray(data.results)) throw new Error('Unexpected ledger shape');
  return data.results.filter(row => row?.object === 'page' && !row.archived && !row.in_trash)
    .map(projectRow).filter(row => row.title && (group === 'needsReview'
      ? row.assignee === '호진' && active.includes(row.stage)
      : row.verifiedAt && verified.includes(row.stage))).slice(0,limit);
}

export async function readWorkLedger(request, { settings, fetcher = fetch, env = process.env } = {}) {
  const token = /^Bearer ([A-Za-z0-9._~-]{1,8192})$/i.exec(request.headers.get('authorization') ?? '')?.[1];
  if (!token) return response(401,{error:'login_required'});
  const signal = AbortSignal.any([request.signal, AbortSignal.timeout(requestTimeoutMs)]);
  let user;
  try {
    const {url,publishable_key:key} = await settings();
    const project = new URL(url);
    if (project.protocol !== 'https:' || !key?.startsWith('sb_publishable_')) throw new Error('Bad auth settings');
    const check = await fetcher(new URL('/auth/v1/user', project.origin), {
      cache:'no-store', redirect:'error', signal,
      headers:{apikey:key, Authorization:'Bearer ' + token},
    });
    if ([400,401,403,404].includes(check.status)) return response(401,{error:'login_required'});
    if (!check.ok) throw new Error('Auth unavailable');
    user = await check.json();
  } catch { return response(503,{error:'auth_unavailable'}); }
  if (!user || user.app_metadata?.blog_admin !== true || !uuid.test(user.id ?? '')) return response(403,{error:'forbidden'});

  const owner = env.WORK_LEDGER_OWNER_ID?.trim();
  const dataSource = env.WORK_LEDGER_NOTION_DATA_SOURCE_ID?.trim();
  const notion = env.WORK_LEDGER_NOTION_TOKEN?.trim();
  if (!uuid.test(owner ?? '')) return response(503,{error:'not_connected'});
  if (user.id.toLowerCase() !== owner.toLowerCase()) return response(403,{error:'forbidden'});
  if (!uuid.test(dataSource ?? '') || !notion) return response(503,{error:'not_connected'});
  try {
    const options = {fetcher, dataSource, token:notion, signal};
    const [needsReview,recentlyVerified] = await Promise.all(Object.keys(filter).map(group => rows({...options,group})));
    return response(200,{needsReview,recentlyVerified});
  } catch { return response(503,{error:'ledger_unavailable'}); }
}
