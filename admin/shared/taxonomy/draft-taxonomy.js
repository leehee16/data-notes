import { normalizeSearch } from '../../search.js';

export { normalizeSearch };
export const tagLimitMessage = '태그는 10개까지, 태그 하나는 40자까지예요.';

export function parseTags(text) {
  const seen = new Set();
  return text.split(/[,，]/).map(value => value.trim()).filter(value => {
    const key = normalizeSearch(value);
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
export const validTags = tags => tags.length <= 10 && tags.every(tag => [...tag].length <= 40);

// 대소문자만 다르면 같은 태그다(DB의 blog.tag_key와 같은 셈)
export const sameTag = (one, other) => normalizeSearch(one) === normalizeSearch(other);
// 이름 목록에서 from을 to로 바꾼다. to가 비면 뺀다. 이미 to가 있으면 한 번만 남는다
export function replaceTag(tags, from, to) {
  const next = [];
  for (const tag of tags.map(tag => sameTag(tag, from) ? to : tag)) if (tag && !next.some(one => sameTag(one, tag))) next.push(tag);
  return next;
}
