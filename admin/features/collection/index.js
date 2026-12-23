export default {
  key:'collection', label:'데이터 수집 관제', group:'관리', order:64, href:'/collection/',
  module:() => import('./view.js'),
  mount:(mod, ctx) => mod.mountCollection(ctx),
  widgets:(mod, ctx) => mod.dashboardWidgets(ctx),
};
