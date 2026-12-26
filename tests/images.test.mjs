import test from 'node:test';
import assert from 'node:assert/strict';
import MarkdownIt from 'markdown-it';
import { fitWithin, keepsFile, createImages } from '../admin/images.js';
import { applyRules } from '../admin/features/editor/markdown-rules.js';
import { insertion } from '../admin/features/editor/block-list.js';
import { brief } from '../admin/features/editor/comment-logic.js';
import { publishedBody } from '../lib/published.js';

const id = '3f0c1a52-7b1e-4c55-9d0a-6f2f5c1d2e90', fence = (body, title = '') => '```image' + title + '\n' + body + '\n```';
const write = applyRules(new MarkdownIt({html:false}), 'https://site.test/', {edit:true});

test('줄이기: 비율은 그대로, 작은 것은 키우지 않는다', () => {
  assert.deepEqual(fitWithin(4032, 3024, 2048), {width:2048, height:1536});
  assert.deepEqual(fitWithin(300, 200, 2048), {width:300, height:200});
  assert.deepEqual(fitWithin(10000, 2, 480), {width:480, height:1});
  assert.equal(keepsFile('image/png', 1280, 800), true);
  assert.equal(keepsFile('image/png', 5120, 2880), false);
  assert.equal(keepsFile('image/jpeg', 800, 600), false);
  assert.equal(keepsFile('image/gif', 5000, 600), true);
});

test('글 관리: 번호만 두고, 잘못 적으면 알려 준다', () => {
  const html = write.render('앞\n\n' + fence(id, ' 책방 <지도>') + '\n\n뒤');
  assert.match(html, new RegExp(`<figure class="blk" data-blk="image"[^>]*><figcaption>책방 &lt;지도&gt;</figcaption><img class="blk-image" data-image="${id}" alt="책방 &lt;지도&gt;" decoding="async"></figure>`));
  assert.match(write.render(fence('https://a.test/a.png')), /blk-hint">이미지 번호 하나만/);
  assert.match(write.render(fence('')), /blk-hint">내용이 비어/);
  assert.equal(brief(fence(id, ' 책방 지도')), '이미지 · 책방 지도');
  assert.equal(brief(fence(id)), '이미지');
});

test('공개한 글: 읽을 수 있는 이미지만 크기와 함께 나간다', () => {
  const row = {paragraphs:[fence(id), fence(id.replace('3f', '4f'))], comments_public:false, blog_publication_comments:[],
    blog_publication_images:[{images:{id, file_path:'a/b.jpg', width:1200, height:800}}, {images:null}]};
  const [shown, hidden] = publishedBody(row).paragraphs;
  assert.match(shown.html, new RegExp(`width="1200" height="800" decoding="async" loading="lazy" src="/images/${id}/"`));
  assert.equal(hidden.html, '');
});

test('넣은 이미지는 혼자 한 문단이다', () => {
  assert.equal(insertion({kind:'image', text:id}, {before:'첫 줄', after:'\n둘째 줄'}).insert, '\n\n' + fence(id) + '\n');
  assert.equal(insertion({kind:'image', text:id}, {before:'', after:''}).insert, fence(id) + '\n\n');
});

test('보이기: 같은 이미지는 한 번만 묻고, 없는 것은 알린다', async () => {
  const asked = [], node = image => ({dataset:{image}, isConnected:true, hasAttribute(name) { return name === 'src' && Boolean(this.src); }});
  const client = {from:() => ({select:() => ({in:async (_, ids) => { asked.push(ids); return {data:ids.filter(x => x === id).map(x => ({id:x, file_path:'o/a.jpg', small_path:'o/a.small.jpg', width:4, height:3})), error:null}; }})}),
    storage:{from:() => ({createSignedUrls:async paths => { asked.push(paths); return {data:paths.map(path => ({path, signedUrl:'https://s.test/' + path})), error:null}; }})}};
  const images = createImages(client, 'o'), nodes = [node(id), node(id), node('none')], lost = [];
  await images.show({querySelectorAll:() => nodes}, {small:true, onMissing:x => lost.push(x)});
  assert.deepEqual(asked, [[id, 'none'], ['o/a.small.jpg']]);
  assert.deepEqual([nodes[0].src, nodes[1].width], ['https://s.test/o/a.small.jpg', 4]);
  assert.deepEqual(lost, [nodes[2]]);
  const again = node(id);
  void images.show({querySelectorAll:() => [again]}, {small:true});
  assert.equal(again.src, 'https://s.test/o/a.small.jpg'); // 기다리지 않고 바로
  assert.equal(asked.length, 2);
});
