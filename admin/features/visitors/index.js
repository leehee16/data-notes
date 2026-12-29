export default {
  key:'visitors', label:'통계', group:null, order:50, href:'/visitors/',
  module:() => import('./visitors.js'),
  mount:(mod, ctx) => mod.mountVisitors(ctx),
};
