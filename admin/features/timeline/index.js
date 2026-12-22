export default {
  key:'timeline', label:'타임라인', group:'기록', order:30, href:'/timeline/',
  module:() => import('./timeline.js'),
  mount:(mod, ctx) => mod.mountTimeline(ctx.client),
};
