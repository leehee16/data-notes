// 클립보드의 타이틀·분류 읽기와 분류별 묶기. 화면 없이 돌아서 Node 테스트가 그대로 읽는다.
export const uncategorized = '분류 전';

// 항목의 정리 값(타이틀·분류 key). ids는 clipboard_items.id
export async function loadInsights(client, ids, signal) {
  const map = new Map();
  const unique = [...new Set(ids.filter(Boolean))];
  for (let i = 0; i < unique.length; i += 150) {
    const {data, error} = await client.from('clipboard_item_insights')
      .select('clipboard_item_id,category,title,updated_at')
      .in('clipboard_item_id', unique.slice(i, i + 150)).abortSignal(signal);
    if (error) throw error;
    for (const row of data ?? []) map.set(row.clipboard_item_id, row);
  }
  return map;
}

export async function loadCategories(client, signal) {
  const {data, error} = await client.from('clipboard_categories').select('id,key,name,created_at')
    .order('created_at', {ascending:true}).order('id', {ascending:true}).abortSignal(signal);
  if (error) throw error;
  return data ?? [];
}

export const categoryOf = (row, categories) => categories.find(c => c.key === row.insight?.category) ?? null;

// 분류별 묶음. '분류 전'(분류가 없거나 지운 분류)이 맨 위, 그다음 만든 순서. 빈 묶음은 뺀다.
// 묶음 안 순서는 들어온 순서(최신순) 그대로.
export function groupByCategory(rows, categories) {
  const groups = [{key:'', name:uncategorized, rows:[]}, ...categories.map(c => ({key:c.key, name:c.name, rows:[]}))];
  const byKey = new Map(groups.map(group => [group.key, group]));
  for (const row of rows) (byKey.get(row.insight?.category) ?? groups[0]).rows.push(row);
  return groups.filter(group => group.rows.length);
}
