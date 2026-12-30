// 본문의 엔티티 참조: ((ref:번호))만 저장하고, 화면에는 그 엔티티의 지금 이름을 보인다.
// 같은 규칙: DB의 blog.entity_mentions, blog.plain.
const number = '[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}';
export const refPattern = flags => new RegExp(`\\(\\(ref:(${number})\\)\\)`, flags);
export const refText = id => `((ref:${id}))`;
export const kindNames = {service:'서비스', person:'사람', technology:'기술', place:'장소'};
export const missingName = '열 수 없는 참조'; // 보관했거나 읽을 권한이 없는 것

// 읽어 온 엔티티(번호 → {name}). 화면이 읽은 뒤 넣는다(features/editor/post-entities.js). 읽기 전에는 '…'
let entities = null;
export function useEntities(map) { entities = map; }
export const entityName = id => entities ? entities.get(id)?.name ?? missingName : '…';
export const named = text => text.replace(refPattern('g'), (_, id) => entityName(id));
