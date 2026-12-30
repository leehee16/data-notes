import {fromClipboard, fromDrafts, fromInbox, fromManualOrders, fromThings, fromTracker} from './timeline-events.js';

export const actors = {mine:'내 활동', other:'다른 사람·에이전트', unknown:'주체 미상'};
export const modes = {manual:'직접 입력', auto:'자동 기록', unknown:'방식 미상'};
export function matchesInput(event, actor, mode) {
  return (!actor || event.actor === actor) && (!mode || event.mode === mode);
}

export function inputReader(client, owner, areas, signal) {
  const table = (schema, name) => client.schema(schema).from(name);
  async function read(query) {
    const {data, error} = await query.abortSignal(signal);
    if (error) throw error;
    return data ?? [];
  }
  async function all(query) {
    const rows = [];
    for (;;) {
      const batch = await read(query().range(rows.length, rows.length + 499));
      rows.push(...batch);
      if (batch.length < 500) return rows;
    }
  }

  return async (from, to) => {
    const lo = from + 'T00:00:00+09:00', hi = to + 'T00:00:00+09:00';
    const span = (q, key) => q.gte(key, lo).lt(key, hi);
    const jobs = new Map();
    if (areas.has('things')) jobs.set('물건 기록', async () => fromThings(await all(() =>
      table('life', 'fact').select('fact_id,life_event_id,type,condition,date,date_lo,date_precision,date_estimated,result,object(name),fact_link!inner(kind)')
        .eq('fact_link.kind', 'thing').gte('date_lo', from).lt('date_lo', to).order('fact_id'))));
    if (areas.has('purchases')) jobs.set('직접 등록한 주문', async () => fromManualOrders(await all(() =>
      span(table('purchase', 'manual_order').select('manual_order_id,entered_at,ordered_on,product_name,store,amount'),
        'entered_at').order('manual_order_id'))));
    if (areas.has('clipboard')) jobs.set('클립보드', async () => {
      const clips = (name, fields) => all(() => span(table('clipboard', name).select(fields)
        .is('deleted_at', null), 'created_at').order('id'));
      const [items, archive] = await Promise.all([
        clips('items', 'id,content,created_at,source,file_path'), clips('archive', 'id,clipboard_item_id,content,created_at,source,file_path'),
      ]);
      const insights = new Map();
      for (let i = 0; i < items.length; i += 100) {
        const rows = await read(table('clipboard', 'item_insights').select('clipboard_item_id,title,summary,sensitivity')
          .in('clipboard_item_id', items.slice(i, i + 100).map(item => item.id)));
        for (const row of rows) insights.set(row.clipboard_item_id, row);
      }
      return fromClipboard(items, archive, insights);
    });
    if (areas.has('tracker')) jobs.set('트래커', async () => {
      const [entries, groups, topics] = await Promise.all([
        all(() => table('tracker', 'entries').select('id,tracker_id,category_id,record_date,occurred_at,occurred_at_estimated,source_id')
          .gte('record_date', from).lt('record_date', to).order('id')),
        ...['trackers', 'categories'].map(name => all(() => table('tracker', name).select('id,name').order('id'))),
      ]);
      return fromTracker(entries, groups, topics);
    });
    if (areas.has('editor')) {
      const fields = 'id,title,created_at,writer,writers!blog_drafts_writer_fkey(name),categories(name)';
      const drafts = select => table('blog', 'drafts').select(select).eq('author_id', owner)
        .is('trashed_at', null).eq('is_planned', false).order('id');
      jobs.set('초안', async () => fromDrafts(await all(() => span(drafts(fields), 'created_at'))));
      jobs.set('공개 글', async () => fromDrafts(await all(() =>
        span(drafts(fields + ',publications!inner(published_at)'), 'publications.published_at')), 'published'));
      if (areas.has('dashboard')) jobs.set('수신함', async () => fromInbox(await all(() =>
        span(table('blog', 'inbox_archived_posts').select('id,title,writer_name,viewed_at')
          .eq('author_id', owner), 'viewed_at').order('id'))));
    }
    const results = await Promise.all([...jobs].map(async ([label, run]) => {
      try { return {rows:await run()}; }
      catch { return {rows:[], error:label}; }
    }));
    return {rows:results.flatMap(r => r.rows), errors:results.map(r => r.error).filter(Boolean)};
  };
}
