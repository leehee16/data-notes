// 공개 고르기의 셈: 상태 이름, 함께 보일 개수, 버튼 이름. 화면 없이 Node 테스트로 확인한다.
// 공개한 뒤에 바뀌었는지는 DB 함수 changed_publications가 정한다.
import { askBlock } from '../../shared/post/comment-logic.js';

export const shows = [['private', '나만 보기'], ['post', '글만 공개'], ['post_and_comments', '글과 코멘트 공개']];
// publication: drafts에 딸려 온 publications(없으면 null)
export const publicState = publication => !publication ? 'private' : publication.comments_public ? 'post_and_comments' : 'post';
export const publicLabel = publication => shows.find(([value]) => value === publicState(publication))[1];

// 방문자에게 함께 보일 것을 센다. 지금 글에 없는 문단의 코멘트는 나갈 자리가 없다.
export function countNotes(paragraphs) {
  let comments = 0, answers = 0;
  for (const {position, content, comments:notes} of paragraphs) {
    if (position === null) continue;
    if (askBlock(content)) answers += notes.length; else comments += notes.length;
  }
  return {comments, answers};
}
export function notesLine({comments, answers}) {
  const parts = [comments && `코멘트 ${comments}개`, answers && `답 ${answers}개`].filter(Boolean);
  if (!parts.length) return '아직 남긴 코멘트나 답이 없어요';
  return (parts.length > 1 ? parts.join('와 ') : parts[0]) + '도 함께 보여요';
}

// 고른 상태로 저장할 글만, 먼저 쓴 글부터(새 글이 홈에서 앞에 온다). 이미 그 상태이고 바뀌지 않은 글은 뺀다.
// changed: 공개한 뒤에 바뀐 글의 번호들(Set)
export const toSave = (drafts, show, changed) => drafts
  .filter(({id, publications}) => publicState(publications) !== show || (show !== 'private' && changed.has(id)))
  .sort((a, b) => new Date(a.created_at) - new Date(b.created_at) || a.id.localeCompare(b.id));
// 여러 글의 지금 상태가 모두 같으면 그 상태, 섞여 있으면 null
export function sharedState(drafts) {
  const states = new Set(drafts.map(({publications}) => publicState(publications)));
  return states.size === 1 ? [...states][0] : null;
}

// 바뀐 글을 그대로 공개해 두면 지금 글이 다시 나간다.
export const saveLabel = (show, changed) => changed && show !== 'private' ? '다시 공개' : '저장';
