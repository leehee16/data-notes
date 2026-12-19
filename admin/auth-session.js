export const authStorageKey = 'data-notes-admin';
export const googleStartedKey = 'data-notes-google-start';
const tabMode = 'hojin-login-this-tab';

export const isOneTime = () => sessionStorage.getItem(tabMode) === '1';
export function setOneTime(value) {
  if (value) sessionStorage.setItem(tabMode, '1');
  else sessionStorage.removeItem(tabMode);
}
export function authOptions(oneTime = isOneTime()) {
  return {storage: oneTime ? sessionStorage : localStorage, storageKey:authStorageKey,
    flowType:'pkce',detectSessionInUrl:false,experimental:{passkey:true}};
}
export function discardLocalAuth(oneTime) {
  const store = oneTime ? sessionStorage : localStorage;
  store.removeItem(authStorageKey);
  store.removeItem(authStorageKey + '-code-verifier');
}
