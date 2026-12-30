// 보관함 항목의 분류 목록과 이름. 화면 부품(design/)을 쓰지 않아 Node 테스트에서도 그대로 읽는다.
// DB 스키마(secret.vault_entry)는 그대로 두고, kind에는 허용 값(login·token·secret)을,
// overview.category에는 사용자가 고른 분류 이름을 적어 기존 항목과 100% 호환한다.

// 많이 쓰는 순서. 저장할 때 kind는 이 중 하나를 쓴다.
export const VAULT_CATEGORIES = Object.freeze([
  Object.freeze({ label: '비밀번호', kind: 'secret' }),
  Object.freeze({ label: '토큰', kind: 'token' }),
  Object.freeze({ label: 'API 키', kind: 'token' }),
  Object.freeze({ label: '계정', kind: 'login' }),
  Object.freeze({ label: '기타', kind: 'secret' }),
]);
export const DEFAULT_CATEGORY = VAULT_CATEGORIES[0];
export const VAULT_KINDS = Object.freeze(['login', 'token', 'secret']);

// 예전 항목(kind만 있고 overview.category가 없던 것)의 이름. kind=secret은 이름을 붙이지 않고 비워 둔다.
const LEGACY_KIND_LABEL = Object.freeze({ login: '로그인', token: '토큰' });

// 항목 행에 조용히 보여 줄 분류. 비밀번호(기본값)와 예전 kind=secret 항목은 아무것도 보여 주지 않는다.
export function categoryLabelOf(entry) {
  const stored = entry?.overview?.category;
  if (typeof stored === 'string' && stored.trim()) {
    const label = stored.trim();
    return label === DEFAULT_CATEGORY.label ? '' : label;
  }
  return LEGACY_KIND_LABEL[entry?.kind] ?? '';
}

// 저장된 항목의 분류 이름. 고른 분류가 없으면 kind에서 읽는다.
export function categoryNameOf(entry) {
  const stored = entry?.overview?.category;
  if (typeof stored === 'string' && stored.trim()) return stored.trim();
  return LEGACY_KIND_LABEL[entry?.kind] ?? DEFAULT_CATEGORY.label;
}

// 새 항목의 overview. 기존 항목 호환을 위해 title은 그대로 두고 분류 이름만 곁들인다.
export function overviewOf(key, category = DEFAULT_CATEGORY) {
  return { title: key, category: category.label };
}

export function kindOf(category = DEFAULT_CATEGORY) {
  return category.kind;
}
