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
// 이 로그인이 보는 작업공간의 주인. 주인은 자신, 에이전트는 app_metadata.reads_workspace, 나머지는 null.
export function workspaceOf(user) {
  const meta = user?.app_metadata;
  if (meta?.blog_admin === true) return user.id;
  return meta?.reads_workspace || null;
}
// 메뉴(기능의 key)마다의 권한: read 보기, write 제가 만든 것을 더하고 고치기, manage 전부 고치기와 공개.
// 표 account_access에 적힌 것이 토큰의 access에 실려 온다. 옛 토큰(blog_admin, areas)도 받는다.
export function accessTo(user, area) {
  const meta = user?.app_metadata;
  if (meta?.blog_admin === true) return 'manage';
  return meta?.access?.[area]?.access || meta?.areas?.[area] || null;
}
// 이 메뉴에서 더하고 고칠 수 있는지: write와 manage. read는 보기만 하므로 버튼을 감춘다.
export function canWrite(access) {
  return access === 'write' || access === 'manage';
}
// 작업공간의 주인 계정인지: 에이전트 계정(reads_workspace)은 주인과 달라 거짓이다.
export function isOwner(user) {
  return user?.app_metadata?.blog_admin === true;
}
// 이 메뉴가 이 계정에 보이는지: ownerOnly 메뉴는 주인 계정에만, 나머지는 그 메뉴 권한이 있으면 본다.
export function canSeeFeature(user, feature) {
  if (feature?.ownerOnly && !isOwner(user)) return false;
  return Boolean(accessTo(user, feature.accessArea ?? feature.key));
}
