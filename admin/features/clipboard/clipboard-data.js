// 클립보드의 타이틀·분류 읽기와 분류별 묶기. 화면 없이 돌아서 Node 테스트가 그대로 읽는다.
import { matchesWords, normalizeSearch } from '../../search.js';

export const uncategorized = '분류 전';

// 항목의 정리 값(타이틀·분류 key). ids는 clipboard.items의 id
export async function loadInsights(client, ids, signal) {
  const map = new Map();
  const unique = [...new Set(ids.filter(Boolean))];
  for (let i = 0; i < unique.length; i += 150) {
    const {data, error} = await client.schema('clipboard').from('item_insights')
      .select('clipboard_item_id,category,title,updated_at')
      .in('clipboard_item_id', unique.slice(i, i + 150)).abortSignal(signal);
    if (error) throw error;
    for (const row of data ?? []) map.set(row.clipboard_item_id, row);
  }
  return map;
}

// 정한 순서대로. 순서가 아직 없는 새 분류는 맨 뒤에 만든 순서로.
export async function loadCategories(client, signal) {
  const {data, error} = await client.schema('clipboard').from('categories').select('id,key,name,created_at')
    .order('position', {ascending:true, nullsFirst:false})
    .order('created_at', {ascending:true}).order('id', {ascending:true}).abortSignal(signal);
  if (error) throw error;
  return data ?? [];
}

export const categoryOf = (row, categories) => categories.find(c => c.key === row.insight?.category) ?? null;

// 왼쪽 분류 목록. key null은 '전체', ''은 '분류 전'(분류가 없거나 지운 분류). 만든 분류는 0건이어도 보인다.
// '분류 전'은 항목이 있거나 고른 상태일 때만 보인다.
export function categoryTabs(rows, categories, selected = null) {
  const counts = new Map();
  for (const row of rows) {
    const key = categoryOf(row, categories)?.key ?? '';
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const tabs = [{key:null, name:'전체', count:rows.length}];
  if (counts.has('') || selected === '') tabs.push({key:'', name:uncategorized, count:counts.get('') ?? 0});
  return tabs.concat(categories.map(c => ({key:c.key, name:c.name, count:counts.get(c.key) ?? 0})));
}

// 고른 분류의 항목. 들어온 순서(최신순) 그대로.
export const rowsIn = (rows, categories, selected) => selected === null ? rows
  : rows.filter(row => (categoryOf(row, categories)?.key ?? '') === selected);

// 검색: 단어가 이름에 들어간 분류의 key.
export const categoryKeys = (word, categories) => categories
  .filter(c => matchesWords([c.name], [normalizeSearch(word)])).map(c => c.key);

// 검색: 단어마다 찾은 줄(lists)에 모두 있는 줄만 남기고, orderColumn이 최신인 것부터.
export function rowsInAll(lists, orderColumn) {
  const [first = [], ...rest] = lists;
  const others = rest.map(rows => new Set(rows.map(row => row.id)));
  return [...new Map(first.map(row => [row.id, row])).values()]
    .filter(row => others.every(ids => ids.has(row.id)))
    .sort((a, b) => String(b[orderColumn] ?? '').localeCompare(String(a[orderColumn] ?? '')) || String(b.id).localeCompare(String(a.id)));
}
