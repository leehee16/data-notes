// 글 목록의 상태는 URL·필터·칩이 함께 쓴다. 브라우저 없이 시험하는 셈만 둔다.
import { normalizeSearch } from '../../search.js';

const tabs = ['active', 'planned', 'groups', 'kept', 'trash'];
const statuses = ['all', 'unread', 'updated', 'read'];
const sorts = ['updated', 'created', 'title'];
const layouts = ['list', 'compact'];
const keys = ['tab', 'status', 'writer', 'tag', 'category', 'q', 'show', 'sort', 'layout'];
const oneOf = (value, values, fallback) => values.includes(value) ? value : fallback;
export function listFiltersFrom(search = '') {
  const p = new URLSearchParams(search);
  return {tab:oneOf(p.get('tab'), tabs, 'active'), status:oneOf(p.get('status'), statuses, 'all'),
    writer:p.get('writer') ?? '', tags:[...new Set(p.getAll('tag').filter(Boolean))],
    category:p.get('category') ?? '', query:p.get('q') ?? '',
    show:oneOf(p.get('show'), ['private', 'post', 'post_and_comments'], ''),
    sort:oneOf(p.get('sort'), sorts, 'updated'), layout:oneOf(p.get('layout'), layouts, 'list')};
}
export function listFiltersUrl(href, state) {
  const url = new URL(href, 'https://hojinlee.com');
  for (const key of keys) url.searchParams.delete(key);
  const put = (key, value, fallback = '') => { if (value && value !== fallback) url.searchParams.set(key, value); };
  put('tab', state.tab, 'active'); put('status', state.status, 'all'); put('writer', state.writer);
  for (const tag of new Set(state.tags ?? [])) if (tag) url.searchParams.append('tag', tag);
  put('category', state.category); put('q', state.query?.trim()); put('show', state.show);
  put('sort', state.sort, 'updated'); put('layout', state.layout, 'list');
  return url.pathname + url.search + url.hash;
}
export const hasListFilters = state => Boolean(state.query?.trim() || state.show || state.category || state.writer || state.tags?.length || state.status !== 'all');
export const matchesWriter = (post, value) => !value || post.writer === value || post.writers?.name === value;
export const matchesTags = (post, tags = []) => tags.every(tag => post.topics?.includes(tag));

// 한 글에 같은 태그가 여러 번 있어도 글 수는 한 번만 센다. 다른 필터에 맞는 글을 재료로 쓴다.
export function tagChoices(posts, {query = '', selected = [], expanded = false, limit = 10} = {}) {
  const counts = new Map();
  for (const post of posts) for (const tag of new Set(post.topics ?? [])) if (tag) counts.set(tag, (counts.get(tag) ?? 0) + 1);
  const words = normalizeSearch(query).split(/\s+/).filter(Boolean);
  const all = [...counts].map(([value, count]) => ({value, count})).filter(({value}) => {
    const name = normalizeSearch(value).replace(/\s+/g, '');
    return words.every(word => name.includes(word));
  }).sort((a, b) => b.count - a.count || a.value.localeCompare(b.value, 'ko'));
  const visible = expanded || words.length ? all : all.slice(0, limit);
  // 고른 조건은 0건이거나 검색 밖이어도 유지하여 사용자가 해제할 수 있게 한다.
  for (const value of selected) if (!visible.some(item => item.value === value)) visible.push({value, count:counts.get(value) ?? 0});
  return {items:visible, total:all.length, hasMore:!expanded && !words.length && all.length > limit};
}
export function writerChoices(posts) {
  const found = new Map();
  for (const post of posts) {
    const value = post.writer || post.writers?.name;
    if (!value) continue;
    const entry = found.get(value) ?? {value, name:post.writers?.name || value, badge:post.writers?.badge, count:0};
    entry.count++; found.set(value, entry);
  }
  return [...found.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'ko'));
}
export function rowTags(post, limit = 3) {
  const category = normalizeSearch(post.category || post.categories?.name);
  const tags = [...new Set(post.topics ?? [])].filter(tag => tag && normalizeSearch(tag) !== category);
  return {shown:tags.slice(0, limit), extra:Math.max(0, tags.length - limit), hidden:tags.slice(limit)};
}
