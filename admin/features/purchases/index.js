export default {
  key:'purchases', label:'구매 연결', group:'살림', order:45, href:'/purchases/',
  module:() => import('./purchases.js'),
  mount:(mod, ctx) => mod.mountPurchases(ctx.client),
};
