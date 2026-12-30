export default {
  key:'tracker', reloadOnQuery:true, label:'트래커', icon:'M3 12h4l3 8 4-16 3 8h4', group:'관리', order:60, href:'/trackers/',
  module:() => import('./record-garden.js'),
  mount:(garden, ctx) => garden.mountRecordGarden(ctx.client, ctx.params.get('tracker'), ctx.access, ctx.params),
};
