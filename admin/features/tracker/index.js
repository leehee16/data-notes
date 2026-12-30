export default {
  key:'tracker', label:'트래커', group:'관리', order:60, href:'/trackers/',
  module:() => import('./record-garden.js'),
  mount:(garden, ctx) => garden.mountRecordGarden(ctx.client, ctx.params.get('tracker'), ctx.access),
};
