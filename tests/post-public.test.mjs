import test from 'node:test';
import assert from 'node:assert/strict';
import { countNotes, notesLine, publicLabel, publicState, saveLabel, sharedState, toSave } from '../admin/features/editor/public-logic.js';
import { keepShown, pickAll } from '../admin/features/editor/pick-logic.js';
import { bodyPattern, isFound, isPicked } from '../admin/features/editor/find-logic.js';
import { searchWords } from '../admin/search.js';
import { publishedBody, publishedPost } from '../lib/published.js';
import { cardOf, summaryOf } from '../admin/shared/post/post-summary.js';
import { cardDay, postTime } from '../app/design/card-day.js';

test('공개 상태 이름', () => {
  assert.deepEqual([null, {comments_public:false}, {comments_public:true}].map(publicState), ['private', 'post', 'post_and_comments']);
  assert.deepEqual([null, {comments_public:false}, {comments_public:true}].map(publicLabel), ['나만 보기', '글만 공개', '글과 코멘트 공개']);
});

test('여러 글 공개: 상태가 다르거나 바뀐 글만, 먼저 쓴 글부터 저장한다', () => {
  const post = (id, day, publications = null) => ({id, created_at:`2026-12-${day}T00:00:00Z`, publications});
  const drafts = [post('새 글', 28), post('옛 글', 20), post('공개한 글', 21, {comments_public:false}), post('바뀐 글', 22, {comments_public:false})];
  const ids = (show, changed = new Set(['바뀐 글'])) => toSave(drafts, show, changed).map(({id}) => id);
  assert.deepEqual(ids('post'), ['옛 글', '바뀐 글', '새 글']);
  assert.deepEqual(ids('post_and_comments'), ['옛 글', '공개한 글', '바뀐 글', '새 글']);
  assert.deepEqual(ids('private'), ['공개한 글', '바뀐 글']);
  assert.equal(sharedState(drafts), null);
  assert.equal(sharedState(drafts.slice(0, 2)), 'private');
  assert.equal(sharedState(drafts.slice(2)), 'post');
});

test('글 고르기: 모두 고르기와 비우기, 안 보이게 된 글은 뺀다', () => {
  const shown = [{id:'a'}, {id:'b'}, {id:'c'}];
  assert.deepEqual([...pickAll(new Set(['b']), shown)], ['a', 'b', 'c']);
  assert.deepEqual([...pickAll(new Set(['a', 'b', 'c']), shown)], []);
  assert.deepEqual([...keepShown(new Set(['a', 'x']), shown)], ['a']);
});

test('글 찾기: 낱말마다 제목·카테고리·태그나 본문 어디에 있든 찾는다', () => {
  const post = {id:'a', title:'물 가설과 검증', category:'통계', topics:['PostgreSQL']};
  const bodies = new Map([['중앙값', new Set(['a'])], ['평균', new Set(['b'])]]);
  const found = text => isFound(post, searchWords(text), bodies);
  assert.deepEqual(['', '물', 'postgresql 가설', '중앙값', '중앙값 물', '평균', '아직'].map(found), [true, true, true, true, true, false, false]);
  // 띄어쓰기는 무시하고, 정규식 기호는 글자 그대로
  assert.equal(found('가설과검증'), true);
  const inBody = (word, body) => new RegExp(bodyPattern(word), 'i').test(body);
  assert.ok(inBody('아이패드프로', '새 아이패드 프로를 샀다'));
  assert.ok(inBody('아이패드프로', '아이패드\n프로'));
  assert.ok(inBody('a.b(1)', 'call A.b (1)'));
  assert.ok(!inBody('a.b', 'aXb'));
});

test('글 거르기: 공개 상태, 카테고리, 태그, 쓴 사람', () => {
  const post = {category:'통계', topics:['p값'], writers:{name:'Claude'}, publications:{comments_public:false}};
  const picked = more => isPicked(post, {show:'', category:'', topic:'', writer:'', ...more});
  assert.deepEqual([{}, {show:'post'}, {show:'private'}, {category:'통계', topic:'p값'}, {topic:'집계'}, {writer:'Claude'}, {writer:'호진'}].map(picked), [true, true, false, true, false, true, false]);
});

const ask = '```ask 표본\n어떻게 생각하세요?\n```';
const paragraphs = [
  {position:2, content:ask, comments:[{id:'b'}]},
  {position:1, content:'첫 문단', comments:[{id:'a'}, {id:'c'}]},
  {position:null, content:'지운 문단', comments:[{id:'z'}]}];

test('함께 보일 코멘트와 답을 센다. 지운 문단의 것은 빼고', () => {
  const count = countNotes(paragraphs);
  assert.deepEqual(count, {comments:2, answers:1});
  assert.equal(notesLine(count), '코멘트 2개와 답 1개도 함께 보여요');
  assert.equal(notesLine({comments:0, answers:1}), '답 1개도 함께 보여요');
  assert.equal(notesLine({comments:0, answers:0}), '아직 남긴 코멘트나 답이 없어요');
});

test('바뀐 글을 계속 공개하면 버튼이 다시 공개다', () => {
  assert.equal(saveLabel('post_and_comments', true), '다시 공개');
  assert.equal(saveLabel('private', true), '저장');
  assert.equal(saveLabel('post', false), '저장');
});

test('공개한 글의 날짜는 한국 날짜다', () => {
  const post = publishedPost({draft_id:'x', title:'t', categories:null, description:'d', published_at:'2026-12-24T16:00:00Z'});
  assert.equal(post.date, '2026-12-25');
  assert.equal(post.time, '01:00');
  assert.equal(postTime('2026-12-24T15:05:00Z'), '00:05');
  assert.equal(post.slug, 'published-x');
  assert.equal(post.cover, '');
  const more = publishedPost({draft_id:'x', published_at:'2026-12-24T16:00:00Z', cover_image_id:'y', cover:{file_type:'image/png'}, writers:{name:'호진', badge:'toby'}});
  assert.deepEqual([more.cover, more.coverType, more.writer, more.badge], ['/images/y/', 'image/png', '호진', 'toby']);
});

test('공개한 글: 문단마다 그리고, 코멘트와 답을 제 문단에 붙인다', () => {
  const note = (comment_id, n, created_at, more = {}) => ({comment_id, n, quote:null, before_text:'', after_text:'', content:comment_id, created_at, ...more});
  const row = {paragraphs:['<b>x</b> [링크][a] ![그림](https://i.test/x.png) [나쁨](javascript:alert(1))', ask, '[a]: https://e.test'], comments_public:true, writers:{name:'Claude'},
    publication_comments:[note('늦은 답', 2, '2026-12-24T02:00:00Z', {writer:'claude', writers:{name:'Claude', badge:'wave'}}), note('답', 2, '2026-12-24T01:00:00Z', {writer:'hojin', writers:{name:'호진', badge:'toby'}}), note('코멘트', 1, '2026-12-24T01:00:00Z', {quote:'링크'})]};
  const body = publishedBody(row);
  assert.equal(body.writer, 'Claude');
  assert.equal(body.withNotes, true);
  assert.match(body.paragraphs[0].html, /&lt;b&gt;x/);
  assert.match(body.paragraphs[0].html, /<a href="https:\/\/e\.test">링크<\/a>/);
  assert.doesNotMatch(body.paragraphs[0].html, /<img|href="javascript/);
  assert.equal(body.paragraphs[1].question, '어떻게 생각하세요?');
  assert.deepEqual(body.paragraphs[1].notes.map(n => n.id), ['답', '늦은 답']);
  assert.deepEqual(body.paragraphs[1].notes.map(n => n.writer), ['호진', 'Claude']);
  assert.deepEqual(body.paragraphs[1].notes.map(n => n.badge), ['toby', 'wave']);
  assert.deepEqual(body.paragraphs[0].notes.map(n => n.quote), ['링크']);
  assert.equal(publishedBody({...row, comments_public:false, publication_comments:[]}).withNotes, false);
  const replied = publishedBody({...row, publication_comments:[...row.publication_comments, note('답글', 1, '2026-12-24T03:00:00Z', {reply_to:'코멘트'})]});
  assert.deepEqual([replied.paragraphs[0].notes.length, replied.paragraphs[0].notes[0].replies[0].id, replied.paragraphs[0].count], [1, '답글', 2]);
});


test('요약: 요점의 첫 줄, 없으면 문장이 든 첫 문단. 쓴 사람과 언제 쓴 글은 건너뛴다', () => {
  const by = '**쓴 사람:** Claude(에이전트) · 2026년 12월 25일';
  assert.equal(summaryOf(['글쓴이: Claude. 원칙을 적었다.', '첫 문단이다.', '```key\n1. **요점** 하나다.\n2. 둘\n```']), '요점 하나다.');
  assert.equal(summaryOf([by, '# 제목', '본문이 [여기](https://e.test) 있다. \\[1\\]']), '본문이 여기 있다.');
  assert.equal(summaryOf(['2021년 11월에 쓴 글', '문단 별 개요', '1. 서론 : 움직임', '교보문고에 간다.']), '교보문고에 간다.');
  assert.equal(summaryOf(['2026년 12월 11일에 쓴 글. 실험은 이렇다.', '모델은 18종이다.']), '모델은 18종이다.');
  assert.equal(summaryOf(['짧은 말']), '짧은 말');
  assert.equal(summaryOf([]), '');
});

test('카드의 날짜: 공개한 글은 처음 공개한 날, 공개 전이면 만든 날(서울)', () => {
  const row = {id:'a', cover_image_id:null, summary:'요약', writers:{name:'호진'}, created_at:'2026-12-26T16:30:00Z', publications:null};
  assert.equal(cardDay(cardOf(row).at), '2026. 12. 27.');
  assert.equal(cardDay(cardOf({...row, publications:{published_at:'2026-12-28T01:00:00Z'}}).at), '2026. 12. 28.');
});
