// 로그인·복구용 파라미터는 편집기 주소로 전달하지 않는다.
export function legacyEditorPath(params) {
  const view = params.get('view');
  if (view === 'new') return '/editor/new/';
  if (view !== 'editor') return null;
  for (const mode of ['read', 'edit']) {
    const id = params.get(mode);
    if (id) return '/editor/?' + new URLSearchParams({[mode]:id});
  }
  return '/editor/';
}
