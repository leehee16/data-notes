// 글 이름 목록 합치기: 저장소 글과 공개한 글을 최신순으로, slug·title만 남긴다.
export const mergePostNames = (local, published) =>
  [...local, ...published].sort((a, b) => b.at - a.at || a.slug.localeCompare(b.slug)).map(({slug, title}) => ({slug, title}));
