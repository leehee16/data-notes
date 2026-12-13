import {createClient} from './vendor/editor-deps.js';

export async function finishGoogleLogin(code, settings) {
  const started = Number(sessionStorage.getItem('data-notes-google-start'));
  sessionStorage.removeItem('data-notes-google-start');
  const age = Date.now() - started;
  if (!code || !settings || !started || age < 0 || age > 10 * 60 * 1000) {
    throw new Error('Invalid sign-in attempt');
  }
  const {auth} = createClient(settings.url, settings.publishable_key, {auth:{
    storage:sessionStorage, storageKey:'data-notes-admin', flowType:'pkce', detectSessionInUrl:false
  }});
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
    finally { sessionStorage.removeItem('data-notes-admin'); }
    throw error;
  }
}
