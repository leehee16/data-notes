export default {
  key:'clipboard', label:'클립보드', icon:'M9 4h6v3H9z M9 5H6a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-3', group:null, order:20, href:'/clipboard/',
  // 대시보드에서 글 관리를 다녀와도 클립보드 화면은 그대로 둔다.
  keepBehindPersistent:true,
  module:() => import('./view.js'),
  mount:(mod, ctx) => mod.mountClipboardView(ctx),
  widgets:(mod, ctx) => mod.dashboardWidgets(ctx),
  teardown:mod => mod.teardown(),
};
