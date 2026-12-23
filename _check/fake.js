// 가짜 Supabase: 표를 메모리에 두고 필요한 만큼만 흉내 낸다. 내용은 모두 지어낸 것.
const day = n => new Date(Date.now() + n * 864e5).toISOString();
const ymd = n => new Intl.DateTimeFormat('sv-SE', {timeZone:'Asia/Seoul'}).format(new Date(Date.now() + n * 864e5));
export function fakeClient({fail = {}} = {}) {
  let n = 100;
  const id = () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
  const T1 = id(), T2 = id(), C1 = id(), C2 = id(), C3 = id(), K1 = id(), K2 = id(), S1 = id();
  const db = {
    clipboard_categories:[{id:K1, key:'link', name:'링크', position:0}, {id:K2, key:'memo', name:'메모', position:1}],
    clipboard_items:[
      {id:id(), content:'https://example.com/긴-주소/아주-긴-주소', created_at:day(-.01), source:'desktop_web', browser:'Chrome', os:'macOS', updated_at:day(0), deleted_at:null, user_id:'me'},
      {id:id(), content:'장보기: 두부, 파, 우유', created_at:day(-1), source:'mobile_web', browser:'Safari', os:'iOS', updated_at:day(-1), deleted_at:null, user_id:'me'},
      {id:id(), content:'버린 글', created_at:day(-2), source:'mobile_web', updated_at:day(-1), deleted_at:day(-1), user_id:'me'}],
    clipboard_archive:[], clipboard_item_insights:[],
    connectors:[{id:id(), name:'쿠팡 파일', method:'manual', how_to:'마이쿠팡에서 내려받기', data_key:null, last_data_on:ymd(-40), every_days:30, created_at:day(-50)},
      {id:id(), name:'메일', method:'api', how_to:'', data_key:null, last_data_on:ymd(0), every_days:1, created_at:day(-49)}],
    blog_drafts:[{id:id(), author_id:'me', title:'서피스에 우분투 올리기', category:'홈서버', topics:['서피스', 'Ubuntu'], body:'본문', revision:1, created_at:day(-3), updated_at:day(-1), trashed_at:null},
      {id:id(), author_id:'me', title:'제목 없는 메모', category:'', topics:[], body:'', revision:1, created_at:day(-9), updated_at:day(-8), trashed_at:null}],
    trackers:[{id:T1, name:'운동', color:'green', parent_tracker_id:null, description:'매일 조금씩'}, {id:T2, name:'공부', color:'blue', parent_tracker_id:null, description:''}],
    tracker_categories:[{id:C1, tracker_id:T1, name:'달리기', archived_at:null, unit:'km', unit_price:3, parent_category_id:null}, {id:C2, tracker_id:T1, name:'스트레칭', archived_at:null, unit:null, unit_price:1, parent_category_id:null}, {id:C3, tracker_id:T2, name:'영어', archived_at:day(-3), unit:null, unit_price:1, parent_category_id:null}],
    tracker_entries:[0, -1, -1, -3, -8].map((d, i) => ({id:id(), tracker_id:T1, category_id:i % 2 ? C2 : C1, record_date:ymd(d), source_id:null, amount:i % 2 ? 1 : 3, created_at:day(d)})),
    tracker_sources:[{id:S1, name:'아이폰 건강', provider:'apple_health', enabled:true}], tracker_source_rules:[{id:id(), source_id:S1, event_type:'workout', category_id:C1, tracker_id:T1}],
    parcel_lookups:[
      {id:id(), number:'123456789012', state:'tracking', selected_key:'cj', last_error:null, created_at:day(-2), deleted_at:null, candidates:[{key:'cj', label:'CJ대한통운', status:'transit', observedAt:day(-.1), events:[{status:'배송 출발', at:day(-.1)}, {status:'간선 상차', at:day(-1)}]}]},
      {id:id(), number:'555566667777', state:'choose', selected_key:null, last_error:null, created_at:day(-1), deleted_at:null, candidates:[{key:'cj', label:'CJ대한통운'}, {key:'hanjin', label:'한진택배'}]},
      {id:id(), number:'999988887777', state:'delivered', selected_key:'post', last_error:null, created_at:day(-5), deleted_at:null, candidates:[{key:'post', label:'우체국택배', status:'delivered', events:[{status:'배송 완료', at:day(-4)}]}]}],
    home_pins:[{tile_key:'timeline', pinned_at:day(-1)}],
    workspace_dashboard_layouts:[{user_id:'me', layout:{version:1, items:['quota', 'clipboard', 'collection', 'tracker:' + T1]}}],
    model_quota_latest:[{provider:'anthropic', window_minutes:300, remaining_pct:62, resets_at:day(.1), checked_at:day(0), severity:null, locked_reason:null}, {provider:'anthropic', window_minutes:10080, remaining_pct:41, resets_at:day(3), checked_at:day(0)}],
    model_quota_history:[], pipeline_inventory:[], pipeline_sync_sources:[], pipeline_flow_nodes:[], pipeline_flow_edges:[], pipeline_run_history:[],
  };
  const log = [];
  function from(name) {
    const src = name === 'tracker_entries_v2' ? 'tracker_entries' : name;
    const filters = [];
    let op = 'select', values, one = false, max = Infinity, start = 0, sorts = [];
    const q = {};
    const add = f => (...a) => { filters.push(f(...a)); return q; };
    Object.assign(q, {
      select:() => q, order(k, o = {}) { sorts.push([k, o.ascending !== false]); return q; }, limit(v) { max = v; return q; }, range(a, b) { start = a; max = b - a + 1; return q; },
      abortSignal:() => q, single() { one = 'single'; return q; }, maybeSingle() { one = 'maybe'; return q; },
      insert(v) { op = 'insert'; values = v; return q; }, update(v) { op = 'update'; values = v; return q; }, upsert(v) { op = 'insert'; values = v; return q; }, delete() { op = 'delete'; return q; },
      eq:add((k, v) => r => r[k] === v || (k === 'author_id' || k === 'user_id' || k === 'owner_id')), is:add((k, v) => r => (r[k] ?? null) === v), in:add((k, v) => r => v.includes(r[k])),
      gt:add((k, v) => r => r[k] > v), gte:add((k, v) => r => r[k] >= v), lte:add((k, v) => r => r[k] <= v),
      not:add((k, o, v) => r => o === 'is' ? (r[k] ?? null) !== v : !String(v).includes(r[k])),
      then(ok, no) { return new Promise(res => setTimeout(res, 5)).then(run).then(ok, no); },
    });
    function run() {
      const key = op + ':' + src;
      if (op !== 'select') log.push([key, values]);
      if (fail[key]) return {data:null, error:{message:'fake', code:fail[key]}};
      const table = db[src] ??= [];
      let rows;
      if (op === 'insert') { rows = [].concat(values).map(v => ({id:id(), created_at:day(0), ...v})); table.push(...rows); }
      else {
        rows = table.filter(r => filters.every(f => f(r)));
        if (op === 'update') rows.forEach(r => Object.assign(r, values));
        if (op === 'delete') db[src] = table.filter(r => !rows.includes(r));
      }
      for (const [k, up] of [...sorts].reverse()) rows = [...rows].sort((a, b) => (a[k] < b[k] ? -1 : a[k] > b[k] ? 1 : 0) * (up ? 1 : -1));
      rows = rows.slice(start, start + max).map(r => ({...r}));
      if (one) return rows[0] || one === 'maybe' ? {data:rows[0] ?? null, error:null} : {data:null, error:{message:'none'}};
      return {data:rows, error:null};
    }
    return q;
  }
  function rpc(name, args = {}) {
    const q = {abortSignal:() => q, then(ok, no) { return new Promise(r => setTimeout(r, 5)).then(run).then(ok, no); }};
    function run() {
      log.push(['rpc:' + name, args]);
      if (fail['rpc:' + name]) return {data:null, error:{message:'fake', code:fail['rpc:' + name]}};
      const item = db.clipboard_items.find(r => r.id === (args.item_id ?? args.p_item_id));
      if (name === 'save_clipboard_item') { Object.assign(item, {content:args.p_content, updated_at:day(0)}); const i = db.clipboard_item_insights; const old = i.find(x => x.clipboard_item_id === item.id); const v = {clipboard_item_id:item.id, title:args.p_title, category:args.p_category}; if (old) Object.assign(old, v); else i.push(v); return {data:true, error:null}; }
      if (name === 'archive_clipboard_item') { db.clipboard_archive.push({...item, id:id(), clipboard_item_id:item.id, archived_at:day(0), kind:'text'}); return {data:true, error:null}; }
      if (name === 'clipboard_archive_states') return {data:db.clipboard_archive.map(r => ({clipboard_item_id:r.clipboard_item_id})), error:null};
      if (name === 'clipboard_archive_set_trashed') { const r = db.clipboard_archive.find(x => x.id === args.p_archive_id); r.deleted_at = args.p_trashed ? day(0) : null; return {data:true, error:null}; }
      if (name === 'clipboard_archive_trash_page') return {data:db.clipboard_archive.filter(r => r.deleted_at).map(item => ({item})), error:null};
      if (name === 'parcel_trash') { db.parcel_lookups.find(r => r.id === args.p_id).deleted_at = args.p_trash ? day(0) : null; return {data:true, error:null}; }
      if (name === 'parcel_choose') { const r = db.parcel_lookups.find(x => x.id === args.p_id); r.state = 'tracking'; if (args.p_key) r.selected_key = args.p_key; return {data:true, error:null}; }
      if (name === 'tracker_v2_day_counts') { const m = {}; db.tracker_entries.filter(r => r.tracker_id === args.p_tracker_id).forEach(r => { m[r.record_date] = (m[r.record_date] ?? 0) + 1; }); return {data:Object.entries(m).map(([record_date, entry_count]) => ({record_date, entry_count})), error:null}; }
      if (name === 'monitor_status') return {data:[{key:'a', kind:'job', name:'메일 읽기', active:true, status:'succeeded', ok:true, last_at:day(0), every_minutes:10}, {key:'b', kind:'table', name:'배송 표', last_at:day(-3), every_minutes:60}], error:null};
      return {data:[], error:null};
    }
    return q;
  }
  const channel = {on:() => channel, subscribe:() => channel};
  return {db, log, from, rpc, channel:() => channel, removeChannel:async () => {}, auth:{getSession:async () => ({data:{session:{access_token:'x'}}})}, storage:{from:() => ({createSignedUrls:async () => ({data:[]})})}};
}
