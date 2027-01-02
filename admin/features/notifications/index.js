export default {
  key:'notifications', label:'알림센터', group:null, order:2.5, href:'/notifications/', accessArea:'dashboard',
  // 보던 화면 위에 팝업으로 연다(admin/workspace.js).
  popup:true,
  icon:'M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9z M10 20h4',
  module:() => import('./view.js'),
  mount:(mod,ctx) => mod.mountNotifications(ctx),
  // 대시보드의 '알림센터' 카드
  widgets:(mod,ctx) => mod.notificationsWidgets(ctx),
  // 다른 화면에서 들어와도 알림센터 메뉴의 미읽음 점(계정 알림 + 수신함 항목)을 보이게, 메뉴를 만든 뒤 한 번 읽는다
  menuHint:(ctx) => import('./menu-hint.js').then(mod => mod.notificationsMenuHint(ctx)),
}
