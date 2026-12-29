export default {
  key:'worklog', label:'작업일지', group:null, order:45, href:'/worklog/',
  module:() => import('./worklog.js'),
  mount:(mod, ctx) => mod.mountWorklog(ctx),
};
