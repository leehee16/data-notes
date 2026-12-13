// Enable a single, explicitly registered origin. Preview aliases never inherit it.
export function googleCallbackUrl() {
  const configured = process.env.BLOG_GOOGLE_CALLBACK_URL;
  if (!configured) return '';
  try {
    const url = new URL(configured);
    return url.protocol === 'https:' && configured === url.origin + '/data-notes/admin/google/callback/'
      ? configured : '';
  } catch { return ''; }
}

export function callbackForRequest(request) {
  const callback = googleCallbackUrl();
  if (!callback) return '';
  // Next can receive proxy traffic on an internal origin. The browser independently
  // checks the complete HTTPS origin before starting or finishing the exchange.
  return request.headers.get('host') === new URL(callback).host ? callback : '';
}

export async function googleAvailable(settings) {
  if (!googleCallbackUrl()) return false;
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
