const CALLBACK_PATH = '/data-notes/admin/google/callback/';

function exactCallback(configured) {
  if (typeof configured !== 'string' || !configured) return '';
  try {
    const url = new URL(configured);
    return url.protocol === 'https:' && !url.port && configured === url.origin + CALLBACK_PATH
      ? configured : '';
  } catch { return ''; }
}

function additionalCallbacks(raw) {
  if (!raw) return [];
  try {
    const entries = JSON.parse(raw);
    return Array.isArray(entries) ? entries : [];
  } catch { return []; }
}

export function googleCallbackUrl(env = process.env) {
  return exactCallback(env.BLOG_GOOGLE_CALLBACK_URL);
}

export function googleCallbackUrls(env = process.env) {
  const primary = googleCallbackUrl(env);
  const additional = additionalCallbacks(env.BLOG_GOOGLE_ADDITIONAL_CALLBACK_URLS).map(exactCallback);
  return [...new Set([primary, ...additional].filter(Boolean))];
}

export function callbackForRequest(request, env = process.env) {
  // Host only selects a pre-registered URL; it never constructs a callback.
  const host = request.headers.get('host');
  return googleCallbackUrls(env).find(callback => new URL(callback).host === host) ?? '';
}

export async function googleAvailable(settings) {
  if (!googleCallbackUrls().length) return false;
  try {
    const response = await fetch(new URL('/auth/v1/settings', settings.url), {
      headers: { apikey: settings.publishable_key }, cache: 'no-store',
      signal: AbortSignal.timeout(2500)
    });
    if (!response.ok) return false;
    const auth = await response.json();
    return auth.external?.google === true && auth.disable_signup === true;
  } catch { return false; }
}
