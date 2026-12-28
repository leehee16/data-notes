export default {
  key:'accounts', label:'계정 관리', group:'관리', order:90, href:'/accounts/',
  module:() => import('./accounts.js'),
  mount:(mod, ctx) => mod.mountAccounts(ctx),
};
