export default {
  key:'schema', label:'DB 구조', group:'관리', order:90, href:'/schema/',
  module:() => import('./schema.js'),
  mount:(mod, ctx) => mod.mountSchema(ctx),
};
