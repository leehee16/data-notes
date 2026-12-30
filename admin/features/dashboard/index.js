export default {
  key:'dashboard', label:'대시보드', group:null, order:0, top:true, icon:'M4 4h6v6H4z M14 4h6v6h-6z M4 14h6v6H4z M14 14h6v6h-6z', href:'/workspace/',
  // 글 관리를 다녀와도 대시보드는 다시 읽지 않는다.
  keepBehindPersistent:true,
  module:() => import('./view.js'),
  mount:(mod, ctx) => mod.mountDashboard(ctx),
  // 따로 화면이 없는, 대시보드에만 있는 카드
  widgets:(mod, ctx) => mod.dashboardWidgets(ctx),
};
