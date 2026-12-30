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

// 주제인 글 목록. mentionedIds에 든 글은 본문 언급도 함께 가진 글이다. 휴지통 글은 빠진다.
export function buildTopicPosts(drafts, mentionedIds = new Set()) {
  return (drafts ?? []).filter(draft => draft && !draft.trashed_at)
    .map(draft => ({id: draft.id, title: draft.title ?? '',
      updatedAt: draft.updated_at ?? draft.created_at ?? null, mentioned: mentionedIds.has(draft.id)}))
    .sort((a, b) => (Date.parse(b.updatedAt) || 0) - (Date.parse(a.updatedAt) || 0) || String(a.id).localeCompare(String(b.id)));
}

// 연결한 태그가 붙은 작업일지 목록. 글과 따로 본다. 마지막으로 한 날이 늦은 순서.
// 접근 권한 거르기는 DB(blog.entity_worklog_tasks)를 따른다. 권한이 없으면 빈 목록이 온다.
export function buildWorklogTasks(rows) {
  return (rows ?? []).filter(row => row && row.task_id)
    .map(row => ({id: row.task_id, number: row.number ?? null, title: row.title ?? '',
      writer: row.writer ?? '', lastDate: row.last_date ?? null, recordedAt: row.recorded_at ?? null}))
    .sort((a, b) => String(b.lastDate ?? '').localeCompare(String(a.lastDate ?? ''))
      || (Date.parse(b.recordedAt) || 0) - (Date.parse(a.recordedAt) || 0)
      || String(a.id).localeCompare(String(b.id)));
}

// 이 엔티티를 쓴 문장과, 연결한 태그가 붙은 주제 글·작업일지를 따로 읽어 온다.
// 언급을 못 읽으면 null. 주제·작업일지 쪽만 못 읽으면 그 칸만 null이고 나머지는 그대로 온다.
// tag: 연결한 태그 {id, name} 또는 null. topics: [{id, title, updatedAt, mentioned}]
// worklog: [{id, number, title, writer, lastDate, recordedAt}]
export async function loadEntityContext(client, entityId, {name = ''} = {}) {
  const blog = client.schema('blog');
  const [refs, roles, link, worklog] = await Promise.all([
    blog.from('draft_entity_refs').select('draft_id').eq('entity_id', entityId),
    blog.from('entity_post_roles').select('draft_id,role').eq('entity_id', entityId),
    blog.from('tag_entities').select('tag_id').eq('entity_id', entityId),
    blog.from('entity_worklog_tasks').select('task_id,number,title,writer,last_date,recorded_at').eq('entity_id', entityId),
  ]);
  if (refs.error) return null;
  const ids = [...new Set((refs.data ?? []).map(row => row?.draft_id).filter(Boolean))];
  const topicIds = roles.error ? null
    : [...new Set((roles.data ?? []).filter(row => row?.role === 'tag').map(row => row.draft_id).filter(Boolean))];
  let tag = null;
  const tagId = link.error ? null : (link.data ?? [])[0]?.tag_id;
  if (tagId) {
    const found = await blog.from('tags').select('id,name').eq('id', tagId);
    if (!found.error) tag = (found.data ?? [])[0] ?? {id: tagId, name: ''};
  }
  const [mention, topic] = await Promise.all([
    ids.length ? blog.from('drafts')
      .select('id,title,updated_at,created_at,trashed_at,draft_paragraphs(id,position,content)')
      .in('id', ids).is('trashed_at', null)
      .order('updated_at', {ascending: false}).order('id')
      : Promise.resolve({data: [], error: null}),
    topicIds?.length ? blog.from('drafts')
      .select('id,title,updated_at,created_at,trashed_at')
      .in('id', topicIds).is('trashed_at', null)
      .order('updated_at', {ascending: false}).order('id')
      : Promise.resolve({data: [], error: null}),
  ]);
  if (mention.error) return null;
  const drafts = (mention.data ?? []).filter(row => row && !row.trashed_at);
  const allIds = new Set([entityId]);
  for (const draft of drafts) {
    for (const part of draft.draft_paragraphs ?? []) {
      for (const id of entityIdsIn(part?.content ?? '')) allIds.add(id);
    }
  }
  const names = await readEntities(client, [...allIds]);
  if (!names) return null;
  const nameOf = id => names.get(id)?.name || (id === entityId ? name : '');
  const context = buildEntityContext(drafts, entityId, {nameOf});
  const mentioned = new Set(context.sources.map(source => source.id));
  return {...context, tag,
    topics: topicIds === null || topic.error ? null : buildTopicPosts(topic.data, mentioned),
    worklog: worklog.error ? null : buildWorklogTasks(worklog.data)};
}
