// 글 관리에서 공개한 글 하나를 화면에 그릴 모양으로 바꾼다. 읽어 오는 일은 posts.js.
import MarkdownIt from 'markdown-it';
import { publicSiteOrigin } from './public-url.js';
import { applyRules } from '../admin/features/editor/markdown-rules.js';
import { askBlock } from '../admin/features/editor/comment-logic.js';

const markdown = applyRules(new MarkdownIt({html:false}), publicSiteOrigin());
const day = new Intl.DateTimeFormat('sv-SE', {timeZone:'Asia/Seoul'});
export const prefix = 'published-';

export const publishedPost = row => ({
  slug:prefix + row.draft_id, title:row.title, category:row.category,
  date:day.format(new Date(row.published_at)), description:row.description,
});

// {writer, paragraphs:[{html, question, notes}], withNotes}. question이 있으면 질문 칸이고 notes는 그 답이다.
export function publishedBody(row) {
  const env = {};
  markdown.parse(row.paragraphs.join('\n\n'), env); // 글 아래쪽에 적은 링크 주소도 문단마다 쓸 수 있게
  const notes = [...row.blog_publication_comments].sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
  const paragraphs = row.paragraphs.map((content, index) => ({
    html:markdown.render(content, env),
    question:askBlock(content)?.question ?? null,
    notes:notes.filter(note => note.n === index + 1).map(({n, comment_id, ...note}) => ({id:comment_id, ...note})),
  }));
  return {writer:row.blog_writers?.name, paragraphs, withNotes:row.comments_public && notes.length > 0};
}
