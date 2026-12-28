// 방문 기록 한 줄을 만든다(app/visit/route.js가 쓴다). 적지 않을 것이면 null.
// 이름표에 봇이라고 적혀 있거나, 화면 없이 도는 브라우저, 브라우저가 아닌 프로그램.
const automated = /bot\b|crawl|spider|slurp|headless|lighthouse|preview|claude|gpt|fetch|curl|wget|python|java\/|go-http|node|axios|okhttp|dalvik|compatible;/i;

export function visitRow(text, {userAgent, host}) {
  if (!userAgent || !/^mozilla\//i.test(userAgent) || automated.test(userAgent)) return null;
  let sent;
  try { sent = JSON.parse(text); } catch { return null; }
  const {visitor, path, referrer} = sent ?? {};
  if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(visitor)) return null;
  if (typeof path !== 'string' || !/^\/(notes\/([^/?#]+\/)?)?$/.test(path)) return null;
  let slug = null;
  try { slug = /^\/notes\/([^/]+)\/$/.exec(path)?.[1] ?? null; if (slug) slug = decodeURIComponent(slug); } catch { return null; }
  return {slug, row:{visitor_id:visitor, path, referrer_host:referrerHost(referrer, host)}};
}

// 들어온 곳의 호스트. 바로 열었거나 우리 사이트 안에서 옮겨 왔으면 null
export function referrerHost(referrer, own) {
  try {
    const from = new URL(referrer).hostname.replace(/^www\./, '');
    return from && from.length <= 200 && from !== own.replace(/^www\./, '') ? from : null;
  } catch {
    return null;
  }
}
