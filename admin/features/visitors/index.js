export default {
  key:'visitors', label:'통계', group:'관리', order:70, href:'/visitors/',
  module:() => import('./visitors.js'),
  mount:(mod, ctx) => mod.mountVisitors(ctx),
};
