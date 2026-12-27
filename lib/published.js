// 글 관리에서 공개한 글 하나를 화면에 그릴 모양으로 바꾼다. 읽어 오는 일은 posts.js.
import MarkdownIt from 'markdown-it';
import { publicSiteOrigin } from './public-url.js';
import { applyRules } from '../admin/features/editor/markdown-rules.js';
import { askBlock, isAgent } from '../admin/features/editor/comment-logic.js';
import { hasMath, useTex } from '../admin/features/editor/blocks.js';
import { firstPicture } from './card-picture.js';
import { roadFor } from '../admin/features/editor/road-logic.js';

const markdown = applyRules(new MarkdownIt({html:false}), publicSiteOrigin());
const day = new Intl.DateTimeFormat('sv-SE', {timeZone:'Asia/Seoul'});
export const prefix = 'published-';

export const publishedPost = row => ({
  slug:prefix + row.draft_id, title:row.title, category:row.category,
  date:day.format(new Date(row.published_at)), at:Date.parse(row.published_at), description:row.description,
  cover:row.cover_image_id ? `/images/${row.cover_image_id}/` : '',
});

// 홈 카드에 보일 그림. 없으면 null
export const publishedPicture = (paragraphs, width) => firstPicture(markdown.parse(paragraphs.join('\n\n'), {}), {width});

// 수식을 그리는 코드(KaTeX)는 수식이 있는 글을 열 때만 서버가 불러온다. 방문자는 그려진 결과와 모양만 받는다.
export async function prepareMath(row) {
  if (row.paragraphs.some(hasMath)) useTex((await import('katex')).default);
}

// {writer, paragraphs:[{html, question, notes}], withNotes, math, road}. road: 글 옆 길(road-logic.js). math: 수식 모양이 필요한 글. question이 있으면 질문 칸이고 notes는 그 답이다.
export function publishedBody(row) {
  const env = {images:new Map((row.blog_publication_images ?? []).filter(({images}) => images?.file_path)
    .map(({images:{id, width, height}}) => [id, {src:`/images/${id}/`, width, height}]))};
  markdown.parse(row.paragraphs.join('\n\n'), env); // 글 아래쪽에 적은 링크 주소도 문단마다 쓸 수 있게
  const notes = [...row.blog_publication_comments].sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
  const paragraphs = row.paragraphs.map((content, index) => ({
    html:markdown.render(content, env),
    question:askBlock(content)?.question ?? null,
    notes:notes.filter(note => note.n === index + 1).map(({n, comment_id, writer, blog_writers, ...note}) => ({id:comment_id, writer:blog_writers?.name, agent:isAgent(writer), ...note})),
  }));
  const withNotes = row.comments_public && notes.length > 0;
  const comments = withNotes ? paragraphs.reduce((sum, part) => sum + (part.question === null ? part.notes.length : 0), 0) : 0;
  return {writer:row.blog_writers?.name, paragraphs, withNotes, math:row.paragraphs.some(hasMath), road:roadFor(row.paragraphs, comments)};
}
