export default {
  key:'messages', label:'메시지', group:null, order:11, top:true, href:'/messages/', accessArea:'dashboard',
  // 화면을 바꾸지 않고 보던 화면 위에 팝업으로 연다(admin/workspace.js). ?peer= 가 있으면 그 대화를 고른 채로 연다.
  popup:true,
  icon:'M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z',
  module:() => import('./view.js'),
  mount:(mod,ctx) => mod.mountMessages(ctx),
};
