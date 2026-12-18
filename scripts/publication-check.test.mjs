import test from 'node:test';
import assert from 'node:assert/strict';
import {validatePublication} from '../lib/publication-check.mjs';
import {validateMarkdownPublication} from './check-posts.mjs';

const source = info => '---\ntitle: 새 글\n'+info+'\n---\n본문\n';
const report = (file,info) => validateMarkdownPublication(file,source(info)).map(({file,...failure})=>failure);
const codes = input => validatePublication(input).map(({code})=>code);

test('new Markdown and admin inputs get the complete identical errors', () => {
  assert.deepEqual(report('2026-12-20-new.md','kind: data'),validatePublication({kind:'data',data_as_of:'',sources:[]}));
  assert.deepEqual(codes({}),['data_as_of_required','sources_required']);
});
test('existing publication is exempt by exact path, never by author-editable date or legacy flag', () => {
  assert.deepEqual(report('2026-12-09-duplicate-events.md',''),[]);
  const backdated = report('2018-01-01-new.md','legacy: true\ndate: 2017-12-18');
  assert.deepEqual(backdated.map(({code})=>code),['data_as_of_required','sources_required']);
  assert.deepEqual(codes({legacy:true,publishedAt:'2016-01-01'}),['data_as_of_required','sources_required']);
  assert.deepEqual(validatePublication({},{legacy:true}),[]);
});
test('drafts are skipped and ordinary explicitly selected note kinds remain publishable', () => {
  assert.deepEqual(report('2026-12-18-draft.md','published: false'),[]);
  for (const kind of ['note','essay','memo']) {
    assert.deepEqual(report('2026-12-18-note.md','kind: '+kind),[]);
    assert.deepEqual(codes({kind}),[]);
  }
});
test('calendar and source validation are strict without truncating bad dates', () => {
  for (const data_as_of of ['2026-02-30','2026-02-02T00:00:00Z','01-01-2026','0000-01-01','2026-2-01',true]) {
    assert.deepEqual(codes({data_as_of,sources:['   ',null,1]}),['data_as_of_invalid','sources_required']);
  }
  assert.deepEqual(codes({data_as_of:'2024-02-29',sources:'통계청 KOSIS'}),[]);
  assert.deepEqual(report('2026-12-18-valid.md','data_as_of: 2026-12-18\nsources:\n  - 보고서'),[]);
});
test('malformed YAML and missing front matter fail with readable codes', () => {
  assert.equal(validateMarkdownPublication('2026-12-11-loose.md','본문')[0].code,'frontmatter_missing');
  assert.equal(report('2026-12-11-bad.md','sources: [')[0].code,'frontmatter_invalid');
});
