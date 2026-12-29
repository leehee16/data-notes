// 물건 화면과 프로덕트 화면이 같이 쓰는 검색 색인. 새 표는 없고, 화면이 읽어 둔 것에서 글을 모은다.
// 띄어쓰기, 대소문자, 전각 차이는 무시하고(커피필터 → 커피 필터), 친 단어가 모두 어느 글에든 있으면 찾는다.
import {normalizeSearch, searchWords} from '../../search.js';
import {platformText, tagNumbers} from './purchases-model.js';

const squash = text => normalizeSearch(text).replace(/\s/g, '');
export function matchesTyped(texts, typed) {
  const haystack = texts.map(squash);
  return searchWords(typed).every(word => haystack.some(text => text.includes(word)));
}

const fileNames = files => files.map(file => file.name);
const attributeTexts = rows => rows.flatMap(one => [one.attribute.name, ...one.attribute.other_names, one.value, ...fileNames(one.files)]);
// 프로덕트의 글: 이름, 카테고리와 위 갈래, 태그, 프로덕트 속성. categoryText(값): 위 갈래까지 이은 이름
export const productTexts = (product, {data, categoryText, tags, details}) => [
  product.name, categoryText(product.category),
  ...tags.filter(tag => tagNumbers(data, product, tag).length).map(tag => tag.name),
  ...attributeTexts(details?.byProduct.get(product.id) ?? []),
];
// 산 줄의 글: 주문에 적힌 상품명과 옵션, 산 곳, 판매자, 메모. 산 기록 없이 등록한 물건은 줄이 없다
export const lineTexts = line => line ? [line.name, line.option, platformText(line), line.seller, line.memo].filter(Boolean) : [];
// 물건의 글: 별칭, 물건 속성, 기록. records: 물건 번호 → 적은 것들
export const thingTexts = (thing, {details, records}) => [
  thing.alias ?? '', ...attributeTexts(details?.byThing.get(thing.id) ?? []),
  ...(records.get(thing.id) ?? []).flatMap(one => [one.text ?? '', ...fileNames(one.files)]),
];
// 프로덕트 화면의 한 줄. 제외한 줄은 프로덕트에 들지 않아서 그 줄의 글만 본다
export const purchaseTexts = (line, sources) => [
  ...lineTexts(line),
  ...line.recognized && line.product ? productTexts(line.product, sources) : [],
  ...line.things.flatMap(thing => thingTexts(thing, sources)),
];
