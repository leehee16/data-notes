import test from 'node:test';
import assert from 'node:assert/strict';
import { countNotes, isStale, notesLine, publicLabel, publicState } from '../admin/features/editor/public-logic.js';
import { publishedBody, publishedPicture, publishedPost } from '../lib/published.js';

test('공개 상태 이름', () => {
  assert.deepEqual([null, {comments_public:false}, {comments_public:true}].map(publicState), ['private', 'post', 'post_and_comments']);
  assert.deepEqual([null, {comments_public:false}, {comments_public:true}].map(publicLabel), ['나만 보기', '글만 공개', '글과 코멘트 공개']);
});

const ask = '```ask 표본\n어떻게 생각하세요?\n```';
const draft = () => ({title:'제목', category:'통계',
  blog_draft_paragraphs:[
    {position:2, content:ask, blog_comments:[{id:'b'}]},
    {position:1, content:'첫 문단', blog_comments:[{id:'a'}, {id:'c'}]},
    {position:null, content:'지운 문단', blog_comments:[{id:'z'}]}],
  blog_publications:{title:'제목', category:'통계', paragraphs:['첫 문단', ask], comments_public:true,
    blog_publication_comments:[{comment_id:'c'}, {comment_id:'a'}, {comment_id:'b'}]}});

test('함께 보일 코멘트와 답을 센다. 지운 문단의 것은 빼고', () => {
  const count = countNotes(draft().blog_draft_paragraphs);
  assert.deepEqual(count, {comments:2, answers:1});
  assert.equal(notesLine(count), '코멘트 2개와 답 1개도 함께 보여요');
  assert.equal(notesLine({comments:0, answers:1}), '답 1개도 함께 보여요');
  assert.equal(notesLine({comments:0, answers:0}), '아직 남긴 코멘트나 답이 없어요');
});

test('공개한 뒤에 바뀌었는지 안다', () => {
  assert.equal(isStale(draft()), false);
  assert.equal(isStale({...draft(), blog_publications:null}), false);
  assert.equal(isStale({...draft(), title:'새 제목'}), true);
  assert.equal(isStale({...draft(), cover_image_id:'표지'}), true);
  const edited = draft(); edited.blog_draft_paragraphs[1].content = '고친 문단';
  assert.equal(isStale(edited), true);
  const noted = draft(); noted.blog_draft_paragraphs[1].blog_comments.push({id:'d'});
  assert.equal(isStale(noted), true);
  noted.blog_publications.comments_public = false; noted.blog_publications.blog_publication_comments = [];
  assert.equal(isStale(noted), false);
});

test('공개한 글의 날짜는 한국 날짜다', () => {
  const post = publishedPost({draft_id:'x', title:'t', category:'', description:'d', published_at:'2026-12-24T16:00:00Z'});
  assert.equal(post.date, '2026-12-25');
  assert.equal(post.slug, 'published-x');
  assert.equal(post.cover, '');
  assert.equal(publishedPost({draft_id:'x', published_at:'2026-12-24T16:00:00Z', cover_image_id:'y'}).cover, '/images/y/');
});

test('공개한 글: 문단마다 그리고, 코멘트와 답을 제 문단에 붙인다', () => {
  const note = (comment_id, n, created_at, more = {}) => ({comment_id, n, quote:null, before_text:'', after_text:'', content:comment_id, created_at, ...more});
  const row = {paragraphs:['<b>x</b> [링크][a] ![그림](https://i.test/x.png) [나쁨](javascript:alert(1))', ask, '[a]: https://e.test'], comments_public:true, blog_writers:{name:'Claude'},
    blog_publication_comments:[note('늦은 답', 2, '2026-12-24T02:00:00Z', {writer:'claude', blog_writers:{name:'Claude'}}), note('답', 2, '2026-12-24T01:00:00Z', {writer:'hojin', blog_writers:{name:'호진'}}), note('코멘트', 1, '2026-12-24T01:00:00Z', {quote:'링크'})]};
  const body = publishedBody(row);
  assert.equal(body.writer, 'Claude');
  assert.equal(body.withNotes, true);
  assert.match(body.paragraphs[0].html, /&lt;b&gt;x/);
  assert.match(body.paragraphs[0].html, /<a href="https:\/\/e\.test">링크<\/a>/);
  assert.doesNotMatch(body.paragraphs[0].html, /<img|href="javascript/);
  assert.equal(body.paragraphs[1].question, '어떻게 생각하세요?');
  assert.deepEqual(body.paragraphs[1].notes.map(n => n.id), ['답', '늦은 답']);
  assert.deepEqual(body.paragraphs[1].notes.map(n => n.writer), ['호진', 'Claude']);
  assert.deepEqual(body.paragraphs[1].notes.map(n => n.agent), [false, true]);
  assert.deepEqual(body.paragraphs[0].notes.map(n => n.quote), ['링크']);
  assert.equal(publishedBody({...row, comments_public:false, blog_publication_comments:[]}).withNotes, false);
});

test('홈 카드의 그림: 처음 나오는 그래프나 이어진 구조 그림 하나', () => {
  const chart = '```chart 달마다\n| 달 | **가** | 나 |\n| 2026-01 | 1 | 3 |\n| 2026-02 | 2 | null |\n```';
  const alone = '```schema\na\n- id bigint pk\n```', linked = '```schema\na\n- id bigint pk\nb\n- a_id bigint > a.id\n```';
  assert.equal(publishedPicture(['글', alone, '| 가 | 나 |\n| --- | --- |\n| 1 | 2 |', chart, linked], 330).kind, 'line');
  assert.equal(publishedPicture([alone, linked, chart], 330).kind, 'schema');
  assert.equal(publishedPicture(['글', '```sql\nselect 1\n```', '![그림](https://i.test/x.png)'], 330), null);
});
