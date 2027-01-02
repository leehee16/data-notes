export default {
  key:'worklog', label:'작업일지', icon:'M8 6h13 M8 12h13 M8 18h13 M3.5 6h.01 M3.5 12h.01 M3.5 18h.01', group:'관리', order:45, href:'/worklog/',
  module:() => import('./worklog.js'),
  mount:(mod, ctx) => mod.mountWorklog(ctx),
};
