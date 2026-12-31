// 글 관리에서 찾기와 거르기의 셈. 화면 없이 Node 테스트로 확인한다.
export { bodyPattern, isFound } from '../../shared/post/post-find.js';
import { publicState } from './public-logic.js';
import { matchesWriter, matchesTags } from './list-filters.js';

// 고른 것만. 빈 값은 '전체'
export const isPicked = (post, {show, category, topic, tags = [], writer}) => (!show || publicState(post.publications) === show) &&
  (!category || post.category === category) && (!topic || Boolean(post.topics?.includes(topic))) && matchesTags(post, tags) && matchesWriter(post, writer);
