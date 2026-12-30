export default {
  key:'accounts', label:'계정 관리', icon:'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8z M4 21c0-4 3.6-6 8-6s8 2 8 6', group:'계정', order:100, href:'/accounts/',
  module:() => import('./accounts.js'),
  mount:(mod, ctx) => mod.mountAccounts(ctx),
};
