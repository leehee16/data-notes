export default {
  key:'collection', label:'데이터 수집 관제', group:'모으기', order:10, href:'/collection/',
  module:() => import('./view.js'),
  mount:(mod, ctx) => mod.mountCollection(ctx),
  widgets:(mod, ctx) => mod.dashboardWidgets(ctx),
};
