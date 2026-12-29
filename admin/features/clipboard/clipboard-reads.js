// 목록 읽기: 보기(전체·보관함·휴지통·휴지통의 보관본)와 검색어에 맞는 줄을 읽고, 타이틀·분류, 파일 주소, 보관 여부를 붙인다.
// 화면 없이 돌아서 Node 테스트가 그대로 읽는다.
import { createFileLinks } from '../../shared/files/clipboard-files.js';
import { categoryKeys, loadCategories, loadInsights, rowsInAll } from './clipboard-data.js';

const itemColumns = 'id,content,created_at,source,browser,os,updated_at,deleted_at,file_path,file_type,file_size';
const archiveColumns = 'id,clipboard_item_id,content,created_at,archived_at,source,browser,os,kind,file_path,file_type,file_size';

const isArchive = view => view === 'archive' || view === 'archive-trash';
// 보관본이면 원문의 id. 타이틀·분류는 원문의 id로 찾는다.
const itemId = (view, row) => isArchive(view) ? row.clipboard_item_id : row.id;

// 줄마다 보관했는지(row.archived)를 150개씩 묻는다. 실패하면 거기서 멈추고, 못 물어본 줄은 보관 안 함으로 둔다.
export async function markArchived(client, rows, signal) {
  const kept = new Set();
  for (let i = 0; i < rows.length; i += 150) {
    const {data, error} = await client.schema('clipboard').rpc('archive_states', {
      source_ids:rows.slice(i, i + 150).map(row => row.id), archive_ids:[],
    }).abortSignal(signal);
    if (error) break;
    for (const state of data ?? []) kept.add(state.clipboard_item_id);
  }
  for (const row of rows) row.archived = kept.has(row.id);
}

// max: 한 번에 읽을 줄 수. getCategories(): 지금 화면이 가진 분류(분류 이름으로 찾을 때와 분류를 못 읽었을 때 쓴다).
// 돌려주는 함수: (보기, 검색어, signal) => {rows, categories}
export function createListLoader(client, owner, {max, getCategories}) {
  const linkFiles = createFileLinks(client);

  // 검색·보관 휴지통 RPC는 한 번에 101개까지라 나눠 읽음
  async function readChunks(fn, args, signal) {
    const rows = [];
    while (rows.length < max) {
      const size = Math.min(101, max - rows.length);
      const {data, error} = await client.schema('clipboard').rpc(fn, {...args, p_offset:rows.length, p_limit:size}).abortSignal(signal);
      if (error) throw error;
      rows.push(...(data ?? []).map(row => row.item));
      if ((data ?? []).length < size) break;
    }
    return rows;
  }
  // 띄어 쓴 단어가 모두 있는 항목. 단어마다 DB 검색을 하고, 분류 이름이 맞는 항목을 더한다.
  async function searchRows(view, search, signal) {
    const words = search.split(/\s+/).filter(Boolean).slice(0, 8);
    const categories = getCategories();
    const keys = words.map(word => categoryKeys(word, categories));
    // 분류 이름은 DB 검색에 없어서, 맞는 분류가 있으면 이 보기의 목록을 읽어 분류를 붙여 본다.
    let listed = [], insights = new Map();
    if (keys.some(found => found.length)) {
      listed = await readRows(view, '', signal);
      insights = await loadInsights(client, listed.map(row => itemId(view, row)), signal);
    }
    const lists = await Promise.all(words.map(async (word, index) => {
      const hits = await (view === 'archive-trash'
        ? readChunks('archive_trash_page', {p_term:word}, signal)
        : readChunks('search_items', {p_view:view, p_term:word}, signal));
      return [...hits, ...listed.filter(row => keys[index].includes(insights.get(itemId(view, row))?.category))];
    }));
    return rowsInAll(lists, view === 'archive' ? 'archived_at' : view === 'all' ? 'created_at' : 'deleted_at');
  }
  async function readRows(view, search, signal) {
    if (search) return searchRows(view, search, signal);
    if (view === 'archive-trash') return readChunks('archive_trash_page', {p_term:''}, signal);
    const archived = view === 'archive';
    const orderColumn = archived ? 'archived_at' : view === 'trash' ? 'deleted_at' : 'created_at';
    let query = client.schema('clipboard').from(archived ? 'archive' : 'items').select(archived ? archiveColumns : itemColumns)
      .eq('user_id', owner).order(orderColumn, {ascending:false}).order('id', {ascending:false});
    query = view === 'trash' ? query.not('deleted_at', 'is', null) : query.is('deleted_at', null);
    const {data, error} = await query.range(0, max - 1).abortSignal(signal);
    if (error) throw error;
    return data ?? [];
  }

  return async (view, search, signal) => {
    const [rows, categories] = await Promise.all([
      readRows(view, search, signal),
      // 분류 목록을 못 읽어도 항목은 보여 줌
      loadCategories(client, signal).catch(() => getCategories()),
    ]);
    const insights = await loadInsights(client, rows.map(row => itemId(view, row)), signal);
    for (const row of rows) row.insight = insights.get(itemId(view, row)) ?? null;
    // 주소를 못 받아도 이름은 보여 줌
    await linkFiles(rows).catch(() => {});
    if (view === 'all') await markArchived(client, rows, signal);
    return {rows, categories};
  };
}
