// 고른 글자를 참조로 바꿀 자리 찾기. 화면과 같은 그리기 규칙으로 확인한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import MarkdownIt from 'markdown-it';
import { applyRules } from '../admin/shared/post/markdown-rules.js';
import { entityRef } from '../admin/shared/post/entity-ref.js';
import { linkSpot, paragraphAt, probeId, probeName } from '../admin/features/editor/select-logic.js';

const markdown = applyRules(new MarkdownIt({html:false}), 'https://hojinlee.com/', {edit:true});
const entities = new Map([[probeId, {name:probeName}]]);
// 화면의 textContent처럼 태그를 걷고 기호를 되돌린다
const render = source => markdown.render(source, {entities}).replace(/<[^>]+>/g, '')
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
const pick = (source, word, nth = 0) => {
  const shown = render(source);
  let start = shown.indexOf(word);
  for (let i = 0; i < nth; i++) start = shown.indexOf(word, start + 1);
  return linkSpot({source, shown, start, end:start + word.length, render});
};
const linked = (source, spot) => source.slice(0, spot.from) + entityRef(probeId) + source.slice(spot.to);

test('고른 글자가 원문 어디인지 찾는다', () => {
  const source = '담은 것: **표별** 줄 수, dw 창구, 6단계 순서';
  assert.equal(linked(source, pick(source, 'dw 창구')), '담은 것: **표별** 줄 수, ' + entityRef(probeId) + ', 6단계 순서');
});

test('같은 글자가 여럿이면 고른 것만 바꾼다', () => {
  const source = '창구 하나, **창구** 둘, 창구 셋';
  assert.equal(linked(source, pick(source, '창구', 2)), '창구 하나, **창구** 둘, ' + entityRef(probeId) + ' 셋');
  assert.equal(pick(source, '창구', 0).from, 0);
});

test('링크, 코드, 주소, 참조 안의 글자와 모양이 깨지는 자리는 바꾸지 않는다', () => {
  assert.equal(pick('[깃허브 문서](https://a.b) 참고', '깃허브'), null);
  assert.equal(pick('[[962c3005-b5c4-5b0c-b5d9-b810a6abd607 창구 글]] 참고', '창구'), null);
  assert.equal(pick('`창구` 코드', '창구'), null);
  assert.equal(pick('```sql\nselect 창구\n```', '창구'), null);
  assert.equal(pick('https://example.com/dw', 'dw'), null);
  // 굵게 표시를 걸친 글자는 원문에 이어져 있지 않다
  assert.equal(pick('**dw** 창구', 'dw 창구'), null);
  // 바꾸면 굵게 표시가 풀리는 자리
  assert.equal(pick('**dw 창구**는 하나', 'dw 창구'), null);
});

test('표의 칸과 목록 줄의 글자도 찾는다', () => {
  const list = '- 담은 것: 창구\n- 정할 것: 순서';
  assert.equal(linked(list, pick(list, '순서')), '- 담은 것: 창구\n- 정할 것: ' + entityRef(probeId));
});

test('요소가 글자를 더 그려 화면과 다르면 찾지 않는다', () => {
  assert.equal(linkSpot({source:'창구', shown:'수식 창구', start:3, end:5, render}), null);
});

test('본문에서 문단이 시작하는 자리는 앞 문단부터 센다', () => {
  const body = '같은 말\n\n가운데\n\n같은 말';
  assert.equal(paragraphAt(body, ['같은 말', '가운데', '같은 말'], 2), body.lastIndexOf('같은 말'));
  assert.equal(paragraphAt(body, ['같은 말', '없는 말'], 1), -1);
});
