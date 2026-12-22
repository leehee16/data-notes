export default {
  key:'tracker', label:'기록 잔디', group:'기록', order:40, href:'/trackers/',
  // 기록 잔디와 연동 설정은 같은 주소를 쓰고 쿼리로만 갈린다.
  reloadOnQuery:true,
  module:() => Promise.all([import('./record-garden.js'), import('./activity-tracker.js')]),
  mount:([garden, settings], ctx) => ctx.params.get('view') === 'settings'
    ? settings.mountActivityTracker(ctx.client, ctx.params.get('tracker'))
    : garden.mountRecordGarden(ctx.client, ctx.params.get('tracker')),
};
