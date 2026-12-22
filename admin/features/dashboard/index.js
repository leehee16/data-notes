export default {
  key:'dashboard', label:'대시보드', group:null, order:0, href:'/workspace/',
  // 글 관리를 다녀와도 대시보드는 다시 읽지 않는다.
  keepBehindPersistent:true,
  module:() => import('./view.js'),
  mount:(mod, ctx) => mod.mountDashboard(ctx),
};
