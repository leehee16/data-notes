export default {
  key:'schema', label:'쿼리 편집기', icon:'M12 3c4.97 0 9 1.34 9 3s-4.03 3-9 3-9-1.34-9-3 4.03-3 9-3z M3 6v12c0 1.66 4.03 3 9 3s9-1.34 9-3V6 M3 12c0 1.66 4.03 3 9 3s9-1.34 9-3', group:'관리', order:90, href:'/schema/',
  // 화면을 바꾸지 않고 보던 화면 위에 팝업으로 연다(admin/workspace.js).
  popup:true,
  module:() => import('./schema.js'),
  mount:(mod, ctx) => mod.mountSchema(ctx),
};
