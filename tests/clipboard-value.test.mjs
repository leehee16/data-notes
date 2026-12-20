import test from 'node:test';
import assert from 'node:assert/strict';
import { splitKeyValue, secretLike } from '../admin/clipboard-insight.js';

test('copies the value, not the key, from mixed key/value text', () => {
  assert.deepEqual(splitKeyValue('네이버메일 앱 비밀번호 abcd1234efgh', '네이버메일 앱 비밀번호', '비밀번호'),
    {key:'네이버메일 앱 비밀번호', value:'abcd1234efgh'});
  assert.equal(splitKeyValue('우편번호 03659', '우편번호 03659', '우편번호').value, '03659');
  assert.equal(splitKeyValue('우편번호: 03659', '우편번호 03659', '우편번호').value, '03659');
  assert.equal(splitKeyValue('wifi=hello123', 'wifi', '').value, 'hello123');
  assert.equal(splitKeyValue('집 주소 서울시 종로구 1', '주소', '주소').value, '서울시 종로구 1');
});
test('keeps urls whole', () => {
  assert.equal(splitKeyValue('https://example.com/a', '링크', '').value, 'https://example.com/a');
});
test('falls back to the whole text', () => {
  assert.equal(splitKeyValue('그냥 메모', '메모 제목', '').value, '그냥 메모');
});
test('detects password-like labels', () => {
  assert.ok(secretLike.test('네이버메일 앱 비밀번호'));
  assert.ok(!secretLike.test('우편번호'));
});
