// 보관함 #395: 클립보드 카드 기준 입력·분류 선택·복사 UX.
// 분류 목록·kind 허용값·overview 저장 모양, 자동완성 차단, 눈 버튼·복사 버튼 제거, 칸 클릭 복사.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  DEFAULT_CATEGORY, VAULT_CATEGORIES, VAULT_KINDS,
  categoryLabelOf, categoryNameOf, kindOf, overviewOf,
} from '../admin/features/vault/categories.js';

const read = name => readFile(new URL('../admin/features/vault/' + name, import.meta.url), 'utf8');

test('분류는 많이 쓰는 순서: 비밀번호 → 토큰 → API 키 → 계정 → 기타, kind는 DB 허용값 안', () => {
  assert.deepEqual(VAULT_CATEGORIES.map(category => category.label), ['비밀번호', '토큰', 'API 키', '계정', '기타']);
  assert.equal(DEFAULT_CATEGORY.label, '비밀번호');
  assert.equal(DEFAULT_CATEGORY.kind, 'secret');
  assert.deepEqual(VAULT_CATEGORIES.map(category => category.kind), ['secret', 'token', 'token', 'login', 'secret']);
  assert.deepEqual(VAULT_KINDS, ['login', 'token', 'secret']);
  for (const category of VAULT_CATEGORIES) assert.ok(VAULT_KINDS.includes(category.kind));
});

test('저장 모양: kind는 허용값, overview는 { title, category } (기존 항목과 호환)', () => {
  const byLabel = label => VAULT_CATEGORIES.find(category => category.label === label);
  assert.deepEqual(overviewOf('OPENAI_API_KEY', byLabel('API 키')), { title: 'OPENAI_API_KEY', category: 'API 키' });
  assert.equal(kindOf(byLabel('API 키')), 'token');
  assert.deepEqual(overviewOf('네이버', byLabel('계정')), { title: '네이버', category: '계정' });
  assert.equal(kindOf(byLabel('계정')), 'login');
  assert.equal(kindOf(byLabel('기타')), 'secret');
  assert.deepEqual(overviewOf('현관문', DEFAULT_CATEGORY), { title: '현관문', category: '비밀번호' });
  assert.deepEqual(overviewOf('현관문'), { title: '현관문', category: '비밀번호' });
});

test('행에는 고른 분류만 조용히 보이고 비밀번호(기본)·예전 secret은 생략한다', () => {
  assert.equal(categoryLabelOf({ kind: 'secret', overview: { title: 'a', category: '비밀번호' } }), '');
  assert.equal(categoryLabelOf({ kind: 'token', overview: { title: 'a', category: '토큰' } }), '토큰');
  assert.equal(categoryLabelOf({ kind: 'token', overview: { title: 'a', category: 'API 키' } }), 'API 키');
  assert.equal(categoryLabelOf({ kind: 'login', overview: { title: 'a', category: '계정' } }), '계정');
  assert.equal(categoryLabelOf({ kind: 'secret', overview: { title: 'a', category: '기타' } }), '기타');
  // 예전 항목(kind만 있고 category 없음) 호환
  assert.equal(categoryLabelOf({ kind: 'secret', overview: { title: 'a' } }), '');
  assert.equal(categoryLabelOf({ kind: 'login', overview: { title: 'a' } }), '로그인');
  assert.equal(categoryLabelOf({ kind: 'token', overview: { title: 'a' } }), '토큰');
  assert.equal(categoryNameOf({ kind: 'secret', overview: { title: 'a' } }), '비밀번호');
  assert.equal(categoryNameOf({ kind: 'login', overview: { title: 'a' } }), '로그인');
});

test('입력칸 자동완성 차단: form autocomplete=off, 고유 name, 1Password·LastPass·Bitwarden·브라우저 속성', async () => {
  const entry = await read('entry.js');
  for (const attr of ['data-1p-ignore', 'data-lpignore', 'data-bwignore', 'data-form-type', 'other',
    'autocomplete', 'autocapitalize', 'autocorrect', 'spellcheck']) {
    assert.ok(entry.includes(attr), attr);
  }
  assert.match(entry, /vault-entry-\$\{kind\}/);
  assert.match(entry, /entryName\('k'\)/);
  assert.match(entry, /entryName\('v'\)/);
  // 값 입력칸은 type="password"가 아니라 text + CSS 가림(-webkit-text-security: disc)
  assert.doesNotMatch(entry, /input\.type\s*=\s*'password'/);
  assert.match(entry, /vault-masked/);
  const css = await read('vault.css');
  assert.match(css, /-webkit-text-security:\s*disc/);
  const form = entry.slice(entry.indexOf('export function createQuickAdd'));
  assert.match(form, /setAttribute\('autocomplete',\s*'off'\)/);
  // 눈 모양 값 보기 아이콘은 어디에도 없다
  for (const name of ['card.js', 'view.js', 'entry.js']) {
    const source = await read(name);
    assert.doesNotMatch(source, /EYE|값 보기|값 숨기기/, name);
  }
});

test('분류 선택 플로우: 붙여넣기·Enter·저장으로 열고 Tab/화살표로 이동, Enter로 저장, Escape로 취소', async () => {
  const entry = await read('entry.js');
  assert.match(entry, /addEventListener\('paste'/);
  assert.match(entry, /ArrowDown/);
  assert.match(entry, /ArrowRight/);
  assert.match(entry, /ArrowUp/);
  assert.match(entry, /ArrowLeft/);
  assert.match(entry, /key === 'Tab'/);
  assert.match(entry, /key === 'Escape'/);
  assert.match(entry, /event\.isComposing \|\| composing \|\| event\.keyCode === 229/);
  assert.match(entry, /selected = 0;\s*\/\/ 기본은 첫 번째\(비밀번호\)/);
  // Tab 포커스용: 고른 칩만 tabindex=0, 나머지 -1
  assert.match(entry, /chip\.tabIndex = index === selected \? 0 : -1/);
  // 두 화면 모두 같은 입력 부품과 분류 목록을 붙인다
  const card = await read('card.js');
  const view = await read('view.js');
  for (const source of [card, view]) {
    assert.match(source, /createQuickAdd\(/);
    assert.match(source, /quickAdd\.form, quickAdd\.picker/);
    assert.match(source, /overviewOf\(key, category\)/);
  }
  const picker = await read('vault.css');
  assert.match(picker, /\.vault-category-picker\[hidden\]\s*\{\s*display:\s*none/);
});

test('대시보드 카드: 잠금 버튼 없음, 전체 보기는 왼쪽 아래(클립보드 카드와 같은 자리), 비밀값 문구 없음', async () => {
  const card = await read('card.js');
  const view = await read('view.js');
  // 잠금 버튼은 팝업에만
  assert.doesNotMatch(card, /button\('잠금',/);
  assert.match(view, /button\('잠금'/);
  // 대시보드 카드는 createWidget의 moreHref(오른쪽 위)를 쓰지 않고, 본문 아래 왼쪽에 링크를 붙인다
  assert.doesNotMatch(card, /moreHref/);
  assert.doesNotMatch(card, /actions:\s*\[/);
  assert.match(card, /el\('a',\s*'전체 보기',\s*'vault-all'\)/);
  assert.match(card, /widget\.element\.append\(all\)/);
  const css = await read('vault.css');
  assert.match(css, /\.workspace-tile \.vault-widget\s*\{[^}]*display:\s*flex[^}]*flex-direction:\s*column/);
  assert.match(css, /\.vault-widget \.vault-all\s*\{[^}]*align-self:\s*flex-start[^}]*margin-inline:\s*\.6rem/);
  // '비밀값' 라벨/배지/문구 없음
  for (const name of ['card.js', 'view.js', 'entry.js', 'categories.js']) {
    assert.doesNotMatch(await read(name), /비밀값/, name);
  }
});

test('복사 버튼 없이 항목 칸을 누르면 바로 복사되고 30초 뒤 지워진다', async () => {
  const card = await read('card.js');
  const view = await read('view.js');
  for (const source of [card, view]) {
    assert.doesNotMatch(source, /button\('복사'/);
    assert.match(source, /await copySecret\(value\)/);
    assert.match(source, /30초 뒤 클립보드에서 지워요/);
  }
  // 줄 전체가 버튼이고 클릭하면 복사
  assert.match(card, /el\('button',\s*null,\s*'vault-widget-copy'\)/);
  assert.match(card, /copy\.addEventListener\('click',\s*\(\)\s*=>\s*void copyEntry\(entry, copy\)\)/);
  assert.match(view, /el\('button',\s*null,\s*'vault-copy'\)/);
  assert.match(view, /copy\.addEventListener\('click',\s*\(\)\s*=>\s*void copyEntry\(entry, copy\)\)/);
  const css = await read('vault.css');
  assert.match(css, /\.vault-widget-copy\s*\{[^}]*width:\s*100%/);
  assert.match(css, /\.vault-copy\[data-copied\]/);
});
