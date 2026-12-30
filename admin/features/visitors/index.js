export default {
  key:'visitors', label:'통계', icon:'M4 20V10 M10 20V4 M16 20v-7 M2.5 20h19', group:'관리', order:70, href:'/visitors/',
  module:() => import('./visitors.js'),
  mount:(mod, ctx) => mod.mountVisitors(ctx),
};
