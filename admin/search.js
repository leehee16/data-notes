// 검색 규칙 하나: 대소문자·전각·띄어쓰기 차이는 무시하고(커피필터 → 커피 필터), 띄어 쓴 단어가 모두 있으면 찾는다.
// 작업공간 화면과 공개 '전체 글'이 같이 쓴다.
export const normalizeSearch = value => String(value ?? '').normalize('NFKC').trim().toLocaleLowerCase('ko-KR');
export const searchWords = query => normalizeSearch(query).split(/\s+/).filter(Boolean);
// words: searchWords() 결과. 단어마다 어느 값에 있든 된다.
export function matchesWords(texts, words) {
  const haystack = texts.map(text => normalizeSearch(text).replace(/\s+/g, ''));
  return words.every(word => haystack.some(text => text.includes(word)));
}
