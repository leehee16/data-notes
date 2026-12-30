import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
// 빌드 때 복사되는 design 폴더를 저장소 자리로 잇는다
registerHooks({resolve:(name, from, next) => next(name.replace(/^\.\.\/\.\.\/design\//, '../../../app/design/'), from)});
const {postTags, replaceTag, sameTag} = await import('../admin/shared/taxonomy/tags.js');

test('대소문자와 전각만 다르면 같은 태그다', () => {
  assert.ok(sameTag('PostgreSQL', ' postgresql'));
  assert.ok(sameTag('ＳＱＬ', 'sql'));
  assert.ok(!sameTag('평가', 'AI 평가'));
});

test('글에 적힌 태그 바꾸기: 자리는 그대로, 이미 있으면 한 번만, 비면 뺀다', () => {
  assert.deepEqual(replaceTag(['a', 'SQL', 'b'], 'sql', '디비'), ['a', '디비', 'b']);
  assert.deepEqual(replaceTag(['평가', 'p값', 'AI 평가'], '평가', 'AI 평가'), ['AI 평가', 'p값']);
  assert.deepEqual(replaceTag(['a', 'b'], 'a', null), ['b']);
});

// 뷰 blog.tags, purchase.tags, work.tags와 blog.tag_entities를 읽는 것처럼 답하는 창구
const reader = (blog, purchase, work = [], linked = []) => ({schema:name => ({from:table => ({select:async () => (
  table === 'tag_entities' ? {data:linked, error:null} : {data:{blog, purchase, work}[name], error:null})})})});
const on = {drafts:{trashed_at:null}}, off = {drafts:{trashed_at:'2026-12-28'}};

test('태그는 붙은 곳이 많은 순서이고 휴지통의 글은 세지 않으며, 적은 이름은 있는 표기로 맞춘다', async () => {
  const data = [{id:'1', name:'나', draft_tags:[on]}, {id:'2', name:'SQL', draft_tags:[on, on, off]}, {id:'3', name:'가', draft_tags:[on, off]}];
  const tags = postTags(reader(data, []));
  await tags.read();
  assert.deepEqual(tags.names.items().map(({name, note}) => name + ' ' + note), ['SQL 글 2편', '가 글 1편', '나 글 1편']);
  assert.deepEqual(tags.known(['sql', '새것']), ['SQL', '새것']);
});

test('프로덕트에 붙은 수도 같이 세고, 지우고 합칠 때 말한다', async () => {
  const data = [{id:'1', name:'커피', draft_tags:[on]}, {id:'2', name:'영화', draft_tags:[]}];
  const tags = postTags(reader(data, [{tag_id:'1', product_tags:[{product_number:'a'}]}, {tag_id:'2', product_tags:[{product_number:'b'}]}]));
  await tags.read();
  const [coffee, film] = tags.names.items();
  assert.equal(coffee.note, '글 1편, 프로덕트 1개');
  assert.equal(film.note, '프로덕트 1개');
  assert.equal(tags.names.askRemove(coffee), "'커피' 태그를 지울까요? 글 1편, 프로덕트 1개는 그대로 남아요.");
  assert.equal(tags.names.askMerge(film, coffee), "'커피'에 합칠까요? 프로덕트 1개가 옮겨 가요.");
});

test('작업일지에 붙은 수도 센다', async () => {
  const tags = postTags(reader([{id:'1', name:'택배', draft_tags:[]}], [], [{id:'1', task_tag:[{count:3}]}]));
  await tags.read();
  assert.equal(tags.names.items()[0].note, '테스크 3건');
  assert.equal(tags.names.askRemove(tags.names.items()[0]), "'택배' 태그를 지울까요? 테스크 3건은 그대로 남아요.");
});

test('연결한 엔티티를 태그마다 보이고, 지우거나 합칠 때 연결이 사라진다고 말한다', async () => {
  const data = [{id:'1', name:'깃허브', draft_tags:[on]}, {id:'2', name:'커피', draft_tags:[]}];
  const tags = postTags(reader(data, [], [], [{tag_id:'1', entity_id:'e1', entities:{name:'GitHub', kind:'service'}}]));
  await tags.read();
  const [github, coffee] = tags.names.items();
  assert.deepEqual(github.entity, {id:'e1', name:'GitHub', kind:'service'});
  assert.equal(coffee.entity, null);
  assert.match(tags.names.askRemove(github), /엔티티 연결도 사라져요/);
  assert.match(tags.names.askMerge(github, coffee), /엔티티 연결은 옮겨 가지 않고 사라져요/);
});
