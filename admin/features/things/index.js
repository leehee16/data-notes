export default {
  key:'things', label:'물건', icon:'M21 8l-9-5-9 5v8l9 5 9-5z M3 8l9 5 9-5 M12 13v8', group:'관리', order:30, href:'/things/',
  module:() => import('./things.js'),
  mount:(mod, ctx) => mod.mountThings(ctx),
};
