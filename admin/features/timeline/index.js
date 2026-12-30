export default {
  key:'timeline', label:'타임라인', group:null, order:10, top:true, icon:'M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18z M12 7v5l3 2', href:'/timeline/',
  module:() => import('./timeline.js'),
  mount:(mod, ctx) => mod.mountTimeline(ctx.client, ctx),
};
