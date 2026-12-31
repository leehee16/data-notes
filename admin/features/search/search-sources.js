// 통합 검색이 읽는 곳. 묶음마다 처음 칠 때 한 번 읽어 두고, 그 뒤로는 화면 안에서 찾는다(글 본문만 낱말마다 DB에서 찾는다).
// 계정이 볼 수 있는 화면의 묶음만 만든다.
import { createApi, ORDERS } from '../../shared/purchase/purchases-api.js';
import { connect } from '../../shared/purchase/purchases-model.js';
import { productCategories } from '../../shared/purchase/product-categories.js';
import { productTags } from '../../shared/purchase/product-tags.js';
import { thingAliases } from '../../shared/purchase/thing-aliases.js';
import { attributeStore } from '../../shared/attributes/attributes.js';
import { recordStore } from '../../shared/attributes/records.js';
import { connectDetails, recordsByThing } from '../../shared/attributes/things-model.js';
import { bodyPattern } from '../../shared/post/post-find.js';
import { dayName } from '../../shared/day-name.js';
import { postHits, productHits, taskHits } from './search-logic.js';

const PAGE = 1000; // 한 번에 읽는 줄. 더 있으면 이어 읽는다

async function all(query) {
  const rows = [];
  while (true) {
    const {data, error} = await query().range(rows.length, rows.length + PAGE - 1).abortSignal(AbortSignal.timeout(30000));
    if (error) throw error;
    rows.push(...data);
    if (data.length < PAGE) return rows;
  }
}
// 한 번 읽은 것은 다시 읽지 않는다. 실패하면 다음에 다시 읽는다
function once(read) {
  let kept = null;
  return () => kept ??= read().catch(error => { kept = null; throw error; });
}

function posts(client, owner) {
  const drafts = () => client.schema('blog').from('drafts');
  const list = once(() => all(() => drafts().select('id,title,category,topics,updated_at').eq('author_id', owner).is('trashed_at', null).order('id')));
  const bodies = new Map(); // 낱말 → 본문에 그 낱말이 있는 글 번호들
  return async words => {
    const [found] = await Promise.all([list(), ...words.filter(word => !bodies.has(word)).map(async word => {
      const rows = await all(() => drafts().select('id').eq('author_id', owner).filter('body', 'imatch', bodyPattern(word)).order('id'));
      bodies.set(word, new Set(rows.map(({id}) => id)));
    })]);
    return postHits(found, words, bodies).map(post => ({title:post.title, meta:[post.category, dayName(post.updated_at.slice(0, 10))], query:{read:post.id}}));
  };
}

function tasks(client) {
  const work = () => client.schema('work');
  const list = once(async () => {
    const [rows, links, names] = await Promise.all([
      all(() => work().from('task').select('id,number,title,key,epic(name),log_entry(log_date,result,lesson,better_ask),request(quote),fact(subject,value,evidence)').order('number', {ascending:false})),
      all(() => work().from('task_tag').select('task_id,tag_id').order('task_id').order('tag_id')),
      all(() => work().from('tags').select('id,name').order('id')),
    ]);
    const nameOf = new Map(names.map(tag => [tag.id, tag.name])), tagsOf = new Map();
    for (const {task_id, tag_id} of links) tagsOf.set(task_id, [...tagsOf.get(task_id) ?? [], nameOf.get(tag_id)]);
    return {rows, tagsOf};
  });
  return async words => {
    const {rows, tagsOf} = await list();
    return taskHits(rows, words, tagsOf).map(task => {
      const last = (task.log_entry ?? []).map(day => day.log_date).sort().at(-1);
      return {title:`#${task.number} ${task.title}`, meta:[task.epic?.name, last && dayName(last)], query:{task:task.number}};
    });
  };
}

function products(client) {
  const list = once(async () => {
    const signal = new AbortController().signal;
    const tags = productTags(client), aliases = thingAliases(client), categories = productCategories(client);
    const [state, read, written, noted] = await Promise.all([
      createApi(client, signal)('read'),
      createApi(client, signal, ORDERS)('read').catch(() => ({orders:[]})), // 주문 정보 없이도 이름과 태그로는 찾는다
      attributeStore(client).read(),
      // 물건 보기를 안 받은 계정(42501)은 기록 없이 찾는다
      recordStore(client).read().catch(error => { if (error.code !== '42501') throw error; return []; }),
      tags.read(), aliases.read(), categories.read(),
    ]);
    categories.take(state.categories);
    const data = connect({...state, orders:read.orders}, aliases.list);
    return {data, details:connectDetails(data, written), records:recordsByThing(noted), tags:tags.list, categoryText:categories.fullText};
  });
  return async (words, typed) => productHits(await list(), typed)
    .map(({product, excluded}) => ({title:product.name, meta:[excluded && '제외'], query:{product:product.id}}));
}

// 묶음: {view: 여는 화면, name, failed: 못 읽었을 때의 말, find(words, typed) → [{title, meta, query}]}
export function searchGroups({client, owner, features}) {
  const open = new Set(features.map(feature => feature.key));
  return [
    ['editor', '글', '글을 불러오지 못했어요.', () => posts(client, owner)],
    ['worklog', '테스크', '테스크를 불러오지 못했어요.', () => tasks(client)],
    ['purchases', '프로덕트', '프로덕트를 불러오지 못했어요.', () => products(client)],
  ].filter(([view]) => open.has(view)).map(([view, name, failed, source]) => ({view, name, failed, find:source()}));
}
