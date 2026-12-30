export default {
  key:'dashboard', label:'대시보드', group:null, order:0, top:true, icon:'M4 4h6v6H4z M14 4h6v6h-6z M4 14h6v6H4z M14 14h6v6h-6z', href:'/workspace/',
  // 글 관리를 다녀와도 대시보드는 다시 읽지 않는다.
  keepBehindPersistent:true,
  module:() => import('./view.js'),
  mount:(mod, ctx) => mod.mountDashboard(ctx),
  // 따로 화면이 없는, 대시보드에만 있는 카드
  widgets:(mod, ctx) => mod.dashboardWidgets(ctx),
  // 대시보드를 열지 않은 화면에서도 메뉴의 수신함 미읽음 점을 보이게, 메뉴를 만든 뒤 한 번 읽는다
  menuHint:(ctx) => import('./inbox-card.js').then(mod => mod.inboxMenuHint(ctx)),
};
