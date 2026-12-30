// 글 이름 목록 합치기: 저장소 글과 공개한 글을 최신순으로, slug·title만 남긴다.
export const mergePostNames = (local, published) =>
  [...local, ...published].sort((a, b) => b.at - a.at || a.slug.localeCompare(b.slug)).map(({slug, title}) => ({slug, title}));

// 공개한 글 이름을 페이지씩 읽는다. loadPage(offset)는 한 페이지의 행을 돌려준다.
// 중간에 실패하면 읽은 만큼만 돌려주고 complete를 false로 알려, 부르는 쪽이 불완전한 목록임을 알 수 있게 한다.
export async function collectPublishedNames(loadPage, pageSize = 100) {
  const published = [];
  try {
    for (;;) {
      const rows = await loadPage(published.length);
      published.push(...rows);
      if (rows.length < pageSize) return {published, complete:true};
    }
  } catch (error) {
    console.error(error);
    return {published, complete:false};
  }
}
