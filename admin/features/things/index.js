export default {
  key:'things', label:'물건', group:null, order:35, href:'/things/',
  module:() => import('./things.js'),
  mount:(mod, ctx) => mod.mountThings(ctx),
};
