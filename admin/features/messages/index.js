export default {
  key:'messages', label:'메시지', group:null, order:2.6, href:'/messages/', accessArea:'dashboard',
  // 주소의 ?peer= 가 바뀌면 그 대화를 고른 채로 다시 연다(알림센터의 '메시지 열기' 등).
  reloadOnQuery:true,
  icon:'M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z',
  module:() => import('./view.js'),
  mount:(mod,ctx) => mod.mountMessages(ctx),
};
