export default {
  key:'vault', label:'보관함', group:null, order:12, top:true, href:'/vault/', accessArea:'dashboard',
  // 주인 계정에만 보인다. 에이전트 계정·읽기 계정에는 메뉴와 대시보드 카드를 숨긴다.
  ownerOnly:true,
  // 화면을 바꾸지 않고 보던 화면 위에 팝업으로 연다(admin/workspace.js).
  popup:true,
  icon:'M6 11V7a6 6 0 0 1 12 0v4 M5 11h14v9H5z M12 15v2',
  module:() => import('./view.js'),
  mount:(mod, ctx) => mod.mountVault(ctx),
  widgets:(mod, ctx) => mod.vaultWidgets(ctx),
};
