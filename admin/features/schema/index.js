export default {
  key:'schema', label:'DB 구조', icon:'M12 3c4.97 0 9 1.34 9 3s-4.03 3-9 3-9-1.34-9-3 4.03-3 9-3z M3 6v12c0 1.66 4.03 3 9 3s9-1.34 9-3V6 M3 12c0 1.66 4.03 3 9 3s9-1.34 9-3', group:'관리', order:90, href:'/schema/',
  module:() => import('./schema.js'),
  mount:(mod, ctx) => mod.mountSchema(ctx),
};
