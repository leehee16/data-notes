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
// 이 로그인이 보는 작업공간의 주인. 주인은 자신, 읽기만 하는 계정(AI)은 app_metadata.reads_workspace, 나머지는 null.
export function workspaceOf(user) {
  const meta = user?.app_metadata;
  if (meta?.blog_admin === true) return user.id;
  return meta?.reads_workspace || null;
}
