import {authOptions, discardLocalAuth, googleStartedKey, isOneTime} from './auth-session.js';
import {createClient} from './vendor/editor-deps.js';

export async function finishGoogleLogin(code, settings) {
  const started = Number(sessionStorage.getItem(googleStartedKey));
  sessionStorage.removeItem(googleStartedKey);
  const age = Date.now() - started;
  if (!code || !settings || !started || age < 0 || age > 10 * 60 * 1000) {
    throw new Error('Invalid sign-in attempt');
  }
  const temp = isOneTime();
  const {auth} = createClient(settings.url, settings.publishable_key, {auth:authOptions(temp)});
  const exchange = await auth.exchangeCodeForSession(code);
  if (exchange.error || !exchange.data.session) throw new Error('Exchange failed');
  try {
    const session = exchange.data.session;
    const {data,error} = await auth.getUser(session.access_token);
    if (error || !data.user || data.user.id !== session.user.id ||
        data.user.app_metadata?.blog_admin !== true ||
        !data.user.identities?.some(identity => identity.provider === 'google')) {
      throw new Error('Administrator required');
    }
  } catch (error) {
    try { await auth.signOut({scope:'local'}); }
    finally { discardLocalAuth(temp); }
    throw error;
  }
}
