export default {
  key:'accounts', label:'계정 관리', group:'계정', order:100, href:'/accounts/',
  module:() => import('./accounts.js'),
  mount:(mod, ctx) => mod.mountAccounts(ctx),
};
