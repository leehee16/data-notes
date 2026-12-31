// 보관함 항목의 분류 목록과 이름. 화면 부품(design/)을 쓰지 않아 Node 테스트에서도 그대로 읽는다.
// DB 스키마(secret.vault_entry)는 그대로 두고, kind에는 허용 값(login·token·secret)을,
// overview.category에는 분류 값(영어)을 적는다. 화면에는 한글 이름을 보여 준다.
// 예전 항목은 overview.category에 한글 이름이 적혀 있거나 아예 없어서 둘 다 읽는다.

// 많이 쓰는 순서. 저장할 때 kind는 이 중 하나를 쓴다.
export const VAULT_CATEGORIES = Object.freeze([
  Object.freeze({ value: 'password', label: '비밀번호', kind: 'secret' }),
  Object.freeze({ value: 'token', label: '토큰', kind: 'token' }),
  Object.freeze({ value: 'api_key', label: 'API 키', kind: 'token' }),
  Object.freeze({ value: 'account', label: '계정', kind: 'login' }),
  Object.freeze({ value: 'etc', label: '기타', kind: 'secret' }),
]);
export const DEFAULT_CATEGORY = VAULT_CATEGORIES[0];
export const VAULT_KINDS = Object.freeze(['login', 'token', 'secret']);

// 분류 탭: 전체 + 분류 순서 그대로.
export const ALL_TAB = 'all';
export const VAULT_TABS = Object.freeze([
  Object.freeze({ value: ALL_TAB, label: '전체' }),
  ...VAULT_CATEGORIES.map(({ value, label }) => Object.freeze({ value, label })),
]);

// 예전 항목(kind만 있고 overview.category가 없던 것)의 분류.
const LEGACY_KIND_VALUE = Object.freeze({ login: 'account', token: 'token' });

export function categoryOf(entry) {
  const stored = typeof entry?.overview?.category === 'string' ? entry.overview.category.trim() : '';
  const value = stored || LEGACY_KIND_VALUE[entry?.kind];
  return VAULT_CATEGORIES.find(category => category.value === value || category.label === value) ?? DEFAULT_CATEGORY;
}

export function inTab(entry, tab) {
  return tab === ALL_TAB || categoryOf(entry).value === tab;
}

// 항목 행에 조용히 보여 줄 분류. 비밀번호(기본값)는 아무것도 보여 주지 않는다.
export function categoryLabelOf(entry) {
  const category = categoryOf(entry);
  return category === DEFAULT_CATEGORY ? '' : category.label;
}

// 새 항목의 overview. 기존 항목 호환을 위해 title은 그대로 두고 분류 값만 곁들인다.
export function overviewOf(key, category = DEFAULT_CATEGORY) {
  return { title: key, category: category.value };
}

export function kindOf(category = DEFAULT_CATEGORY) {
  return category.kind;
}
