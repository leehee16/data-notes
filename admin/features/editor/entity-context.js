// 엔티티 상세: 정의와, 읽을 수 있는 글에서 이 엔티티를 쓴 문장을 모은다.
// 문장을 자르는 규칙은 shared/post/entity-ref.js. 읽기 권한(RLS)과 휴지통 거르기는 DB를 따른다.
import { entityIdsIn, entitySentences, entityTokenPositions } from '../../shared/post/entity-ref.js';

const entityColumns = 'id,name,kind,description,official_url,aliases,archived_at';

// 읽을 수 있는 엔티티 정보. 보관한 것(archived_at)은 뺀다. 못 읽으면 null, 읽었으면 Map<번호, 엔티티>
export async function readEntities(client, ids) {
  const unique = [...new Set(ids)].filter(Boolean);
  const map = new Map();
  if (!unique.length) return map;
  const {data, error} = await client.schema('blog').from('entities').select(entityColumns).in('id', unique);
  if (error) return null;
  for (const row of data ?? []) if (row && !row.archived_at) map.set(row.id, row);
  return map;
}

// 글 목록에서 출처별 문장을 만든다. drafts: [{id, title, updated_at, created_at, trashed_at, draft_paragraphs:[{id, position, content}]}]
// 휴지통의 글과 지운 문단(position 없음)은 빠진다. 건수는 남은 문장에서 센다.
export function buildEntityContext(drafts, entityId, {nameOf = () => ''} = {}) {
  const sources = [];
  for (const draft of drafts ?? []) {
    if (!draft || draft.trashed_at) continue;
    const paragraphs = [...(draft.draft_paragraphs ?? [])]
      .filter(part => part && part.position !== null && part.position !== undefined)
      .sort((a, b) => a.position - b.position || String(a.id).localeCompare(String(b.id)));
    const sentences = [];
    let tokens = 0;
    for (const part of paragraphs) {
      const content = part.content ?? '';
      const positions = entityTokenPositions(content, entityId);
      for (const sentence of entitySentences(content, entityId, {nameOf})) {
        const at = positions.findIndex(position => position >= sentence.start && position < sentence.end);
        sentences.push({...sentence, paragraphId: part.id, position: part.position, tokenIndex: tokens + Math.max(0, at)});
      }
      tokens += positions.length;
    }
    if (!sentences.length) continue;
    sources.push({id: draft.id, title: draft.title ?? '', updatedAt: draft.updated_at ?? draft.created_at ?? null, sentences});
  }
  sources.sort((a, b) => (Date.parse(b.updatedAt) || 0) - (Date.parse(a.updatedAt) || 0) || String(a.id).localeCompare(String(b.id)));
  const total = sources.reduce((sum, source) => sum + source.sentences.length, 0);
  return {sources, total, postCount: sources.length};
}

// 이 엔티티를 쓴 문장을 읽어 온다. 없으면 빈 목록, 못 읽으면 null.
export async function loadEntityContext(client, entityId, {name = ''} = {}) {
  const blog = client.schema('blog');
  const refs = await blog.from('draft_entity_refs').select('draft_id').eq('entity_id', entityId);
  if (refs.error) return null;
  const ids = [...new Set((refs.data ?? []).map(row => row?.draft_id).filter(Boolean))];
  if (!ids.length) return {sources: [], total: 0, postCount: 0};
  const {data, error} = await blog.from('drafts')
    .select('id,title,updated_at,created_at,trashed_at,draft_paragraphs(id,position,content)')
    .in('id', ids).is('trashed_at', null)
    .order('updated_at', {ascending: false}).order('id');
  if (error) return null;
  const drafts = (data ?? []).filter(row => row && !row.trashed_at);
  const allIds = new Set([entityId]);
  for (const draft of drafts) {
    for (const part of draft.draft_paragraphs ?? []) {
      for (const id of entityIdsIn(part?.content ?? '')) allIds.add(id);
    }
  }
  const names = await readEntities(client, [...allIds]);
  if (!names) return null;
  const nameOf = id => names.get(id)?.name || (id === entityId ? name : '');
  return buildEntityContext(drafts, entityId, {nameOf});
}
