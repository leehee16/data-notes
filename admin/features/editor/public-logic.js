// 공개 고르기의 셈: 상태 이름, 함께 보일 개수, 공개한 뒤에 바뀌었는지. 화면 없이 Node 테스트로 확인한다.
import { askBlock } from './comment-logic.js';

export const shows = [['private', '나만 보기'], ['post', '글만 공개'], ['post_and_comments', '글과 코멘트 공개']];
// publication: blog_drafts에 딸려 온 blog_publications(없으면 null)
export const publicState = publication => !publication ? 'private' : publication.comments_public ? 'post_and_comments' : 'post';
export const publicLabel = publication => shows.find(([value]) => value === publicState(publication))[1];

// 방문자에게 함께 보일 것을 센다. 지금 글에 없는 문단의 코멘트는 나갈 자리가 없다.
export function countNotes(paragraphs) {
  let comments = 0, answers = 0;
  for (const {position, content, blog_comments} of paragraphs) {
    if (position === null) continue;
    if (askBlock(content)) answers += blog_comments.length; else comments += blog_comments.length;
  }
  return {comments, answers};
}
export function notesLine({comments, answers}) {
  const parts = [comments && `코멘트 ${comments}개`, answers && `답 ${answers}개`].filter(Boolean);
  if (!parts.length) return '아직 남긴 코멘트나 답이 없어요';
  return (parts.length > 1 ? parts.join('와 ') : parts[0]) + '도 함께 보여요';
}

// 공개한 뒤에 글이나 표지, (코멘트까지 공개했다면) 코멘트가 바뀌었는지
export function isStale(draft) {
  const out = draft.blog_publications;
  if (!out) return false;
  const live = draft.blog_draft_paragraphs.filter(p => p.position !== null).sort((a, b) => a.position - b.position);
  if (out.title !== draft.title || out.category !== draft.category || (out.cover_image_id ?? null) !== (draft.cover_image_id ?? null) || JSON.stringify(out.paragraphs) !== JSON.stringify(live.map(p => p.content))) return true;
  if (!out.comments_public) return false;
  const ids = list => JSON.stringify(list.sort());
  return ids(live.flatMap(p => p.blog_comments.map(c => c.id))) !== ids(out.blog_publication_comments.map(c => c.comment_id));
}
