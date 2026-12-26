export default {
  key:'schema', label:'DB 구조', group:'관리', order:66, href:'/schema/',
  module:() => import('./schema.js'),
  mount:(mod, ctx) => mod.mountSchema(ctx),
};
