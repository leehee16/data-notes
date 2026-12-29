// 글 관리에서 공개한 글 하나를 화면에 그릴 모양으로 바꾼다. 읽어 오는 일은 posts.js.
import MarkdownIt from 'markdown-it';
import { publicSiteOrigin } from './public-url.js';
import { postTime } from '../app/design/card-day.js';
import { applyRules } from '../admin/shared/post/markdown-rules.js';
import { unlinked } from '../admin/shared/post/post-link.js';
import { askBlock, threads } from '../admin/shared/post/comment-logic.js';
import { flowSources, hasMath, readyFlow, useTex } from '../admin/shared/post/blocks.js';
import { roadFor } from '../admin/shared/post/road-logic.js';

const markdown = applyRules(new MarkdownIt({html:false}), publicSiteOrigin());
const day = new Intl.DateTimeFormat('sv-SE', {timeZone:'Asia/Seoul'});
export const prefix = 'published-';

export const publishedPost = row => ({
  slug:prefix + row.draft_id, title:row.title, category:row.categories?.name ?? '',
  date:day.format(new Date(row.published_at)), time:postTime(row.published_at), at:Date.parse(row.published_at), description:row.description,
  cover:row.cover_image_id ? `/images/${row.cover_image_id}/` : '', coverType:row.cover?.file_type ?? '', writer:row.writers?.name ?? '', badge:row.writers?.badge,
});

// 수식을 그리는 코드(KaTeX)는 수식이 있는 글을 열 때만 서버가 불러온다. 방문자는 그려진 결과와 모양만 받는다.
export async function prepareMath(row) {
  if (row.paragraphs.some(hasMath)) useTex((await import('katex')).default);
}

// 순서도를 그리는 코드(Mermaid)도 그림이 있는 글을 열 때만 서버가 불러온다. 방문자는 그려진 SVG만 받는다.
export async function prepareFlow(row) {
  const sources = row.paragraphs.flatMap(flowSources);
  if (sources.length) await readyFlow((await import('mermaid')).default, sources);
}

// 데이터 상자에는 공개할 때 저장한 결과를 넣는다. 저장된 결과가 없으면 그 자리는 비어 있다.
// {writer, badge, paragraphs:[{html, question, notes, count}], withNotes, math, road}. road: 글 옆 길(road-logic.js). math: 수식 모양이 필요한 글. question이 있으면 질문 칸이고 notes는 그 답이다.
export function publishedBody({paragraphs:written, ...row}) {
  row.paragraphs = written.map(unlinked); // 글 링크는 아직 제목만 글자로 보인다
  const env = {images:new Map((row.publication_images ?? []).filter(({images}) => images?.file_path)
    .map(({images:{id, width, height}}) => [id, {src:`/images/${id}/`, width, height}]))};
  markdown.parse(row.paragraphs.join('\n\n'), env); // 글 아래쪽에 적은 링크 주소도 문단마다 쓸 수 있게
  const notes = [...row.publication_comments].sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
  const results = new Map((row.publication_query_results ?? []).map(result => [result.n, result]));
  const inPlace = n => notes.filter(note => note.n === n).map(({n:_, comment_id, writer, writers, ...note}) => ({id:comment_id, writer:writers?.name, badge:writers?.badge, ...note}));
  const paragraphs = row.paragraphs.map((content, index) => ({
    html:markdown.render(content, {...env, result:results.get(index + 1)}),
    question:askBlock(content)?.question ?? null,
    notes:threads(inPlace(index + 1)), count:notes.filter(note => note.n === index + 1).length,
  }));
  const withNotes = row.comments_public && notes.length > 0;
  const comments = withNotes ? paragraphs.reduce((sum, part) => sum + (part.question === null ? part.count : 0), 0) : 0;
  return {writer:row.writers?.name, badge:row.writers?.badge, paragraphs, withNotes, math:row.paragraphs.some(hasMath), road:roadFor(row.paragraphs, comments)};
}
