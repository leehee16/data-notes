import { normalizeSearch } from '../../search.js';

// Keep the existing storage fields: category = one topic, topics = multiple tags.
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
