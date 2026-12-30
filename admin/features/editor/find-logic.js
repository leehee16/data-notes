// 글 관리에서 찾기와 거르기의 셈. 화면 없이 Node 테스트로 확인한다.
import { matchesWords } from '../../search.js';
import { publicState } from './public-logic.js';

// 본문은 DB에서 정규식(imatch)으로 찾는다. 글자 사이의 띄어쓰기와 줄바꿈은 건너뛰고, 기호는 글자 그대로 찾는다.
export const bodyPattern = word => [...word].map(letter => letter.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\s*');
// 낱말마다 제목·카테고리·태그나 본문 어디에 있든 된다. bodies: 낱말 → 본문에 그 낱말이 있는 글 번호들(아직 못 읽은 낱말은 없다)
export function isFound(post, words, bodies) {
  const texts = [post.title, post.category, ...(post.topics ?? [])];
  return words.every(word => matchesWords(texts, [word]) || Boolean(bodies.get(word)?.has(post.id)));
}
// 고른 것만. 빈 값은 '전체'
export const isPicked = (post, {show, category, topic, writer}) => (!show || publicState(post.publications) === show) &&
  (!category || post.category === category) && (!topic || Boolean(post.topics?.includes(topic))) && (!writer || post.writers?.name === writer);
