export default {
  key:'parcels', label:'택배 추적', group:null, order:60, href:'/parcels/',
  module:() => import('./parcel-tracker.js'),
  mount:(mod, ctx) => mod.mountParcelTracker(ctx.client),
};
