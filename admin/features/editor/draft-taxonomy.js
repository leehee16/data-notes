// Keep the existing storage fields: category = one topic, topics = multiple tags.
export const normalizeSearch = value => value.normalize('NFKC').trim().toLocaleLowerCase('ko-KR');
export const tagLimitMessage = '태그는 10개, 한 태그당 40자까지 입력할 수 있습니다.';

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
