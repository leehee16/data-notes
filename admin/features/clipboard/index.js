export default {
  key:'clipboard', label:'클립보드', group:'모으기', order:20, href:'/clipboard/',
  // 대시보드에서 글 관리를 다녀와도 클립보드 화면은 그대로 둔다.
  keepBehindPersistent:true,
  module:() => import('./view.js'),
  mount:(mod, ctx) => mod.mountClipboardView(ctx),
  widgets:(mod, ctx) => mod.dashboardWidgets(ctx),
  teardown:mod => mod.teardown(),
};
