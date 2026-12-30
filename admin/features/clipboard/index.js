export default {
  key:'clipboard', label:'클립보드', icon:'M9 4h6v3H9z M9 5H6a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-3', group:null, order:20, href:'/clipboard/',
  // 대시보드 카드의 '전체 보기'와 사이드바에서 화면을 바꾸지 않고 보던 화면 위에 팝업으로 연다(admin/workspace.js).
  popup:true,
  module:() => import('./view.js'),
  mount:(mod, ctx) => mod.mountClipboardView(ctx),
  widgets:(mod, ctx) => mod.dashboardWidgets(ctx),
  teardown:mod => mod.teardown(),
};
