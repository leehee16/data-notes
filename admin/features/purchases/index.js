export default {
  key:'purchases', label:'구매 연결', group:'관리', order:62, href:'/purchases/',
  module:() => import('./purchases.js'),
  mount:(mod, ctx) => mod.mountPurchases(ctx.client),
};
