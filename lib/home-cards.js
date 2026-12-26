// 홈 글 카드 고르기. 고정한 글은 맨 윗줄에, 나머지는 아래 격자에. 둘 다 받은 순서(최신순) 그대로다.
export const newest = 24; // 격자에 놓는 글 수. 나머지는 '전체 글'에서 본다.

// posts: 공개한 글, 최신순. slugs: 고정한 글의 slug. 지금 공개돼 있지 않은 고정은 그냥 지나간다.
export function homeCards(posts, slugs) {
  const pins = new Set(slugs);
  return {pinned:posts.filter(post => pins.has(post.slug)), rest:posts.filter(post => !pins.has(post.slug)).slice(0, newest)};
}
