// 홈 카드 고르기. 고정한 글은 맨 윗줄에, 나머지 글과 글묶음은 아래 격자에 최신순으로 놓는다.
export const newest = 24; // 격자에 놓는 카드 수. 나머지는 '전체 글'에서 본다.

// posts: 공개한 글, 최신순. slugs: 고정한 글의 slug. groups: 글묶음 [{type, name, slugs(쓴 차례대로)}]
// 지금 공개돼 있지 않은 글은 그냥 지나간다. 공개한 글이 두 편 이상일 때부터 묶음 카드가 되고, 그 글들은 격자에서 빠진다.
// cards: 글은 {post}, 묶음은 {group, posts}. 묶음의 글은 시리즈면 첫 편부터, 프로젝트면 최신순이다.
export function homeCards(posts, slugs, groups = []) {
  const pins = new Set(slugs), bySlug = new Map(posts.map(post => [post.slug, post])), place = new Map(posts.map((post, i) => [post.slug, i]));
  const shown = groups.map(group => ({group, posts:group.slugs.map(slug => bySlug.get(slug)).filter(Boolean)})).filter(card => card.posts.length > 1);
  const grouped = new Set(shown.flatMap(card => card.posts));
  for (const card of shown) {
    card.at = Math.min(...card.posts.map(post => place.get(post.slug)));
    if (card.group.type === 'project') card.posts.sort((a, b) => place.get(a.slug) - place.get(b.slug));
  }
  const alone = posts.filter(post => !pins.has(post.slug) && !grouped.has(post)).map(post => ({post, at:place.get(post.slug)}));
  return {pinned:posts.filter(post => pins.has(post.slug)), cards:[...shown, ...alone].sort((a, b) => a.at - b.at).slice(0, newest).map(({at, ...card}) => card)};
}
