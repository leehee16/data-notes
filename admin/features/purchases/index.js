export default {
  key:'purchases', label:'구매', group:'관리', order:60, href:'/purchases/',
  module:() => import('./purchases.js'),
  mount:(mod, ctx) => mod.mountPurchases(ctx),
};
