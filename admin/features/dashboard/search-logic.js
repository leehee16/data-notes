// 대시보드 통합 검색의 셈. 화면 없이 Node 테스트로 확인한다. 찾는 규칙은 화면 검색과 같다(search.js).
import { matchesWords } from '../../search.js';
import { isFound } from '../../shared/post/post-find.js';
import { matchesTyped, productTexts, purchaseTexts, thingTexts } from '../../shared/purchase/product-search.js';

// 글: 글 관리와 같은 칸(제목, 카테고리, 태그, 본문). 늦게 고친 것부터
export const postHits = (drafts, words, bodies) => drafts.filter(post => isFound(post, words, bodies))
  .sort((a, b) => b.updated_at.localeCompare(a.updated_at));

// 테스크: MCP list_tasks와 같은 칸. '#243'은 테스크 번호다. tags: 그 테스크에 붙은 태그 이름
export const taskTexts = (task, tags = []) => [
  task.key, task.title, task.epic?.name, ...tags,
  ...(task.log_entry ?? []).flatMap(day => [day.result, day.lesson, day.better_ask]),
  ...(task.request ?? []).map(one => one.quote),
  ...(task.fact ?? []).flatMap(one => [one.subject, one.value, one.evidence]),
];
export function taskHits(tasks, words, tagsOf = new Map()) {
  return tasks.filter(task => {
    const texts = taskTexts(task, tagsOf.get(task.id));
    return words.every(word => (/^#\d+$/.test(word) && task.number === Number(word.slice(1))) || matchesWords(texts, [word]));
  });
}

// 프로덕트: 프로덕트 화면과 같은 칸(주문의 상품명, 이름, 카테고리, 태그, 속성, 물건 기록). 최근에 산 것부터.
// excluded: 산 줄이 모두 '제외'인 것
export function productHits(sources, typed) {
  const found = new Set();
  for (const line of sources.data.lines) {
    if (line.product && !found.has(line.product) && matchesTyped(purchaseTexts(line, sources), typed)) found.add(line.product);
  }
  // 산 기록 없이 등록한 것
  for (const product of sources.data.productById.values()) {
    if (!product.lines.length && matchesTyped([...productTexts(product, sources), ...product.things.flatMap(thing => thingTexts(thing, sources))], typed)) found.add(product);
  }
  return [...found].map(product => ({product, excluded:product.lines.length > 0 && !product.lines.some(line => line.recognized)}));
}
