export default {
  key:'taxonomy', label:'분류 편집기', icon:'M3 5.5V11l9.5 9.5 8-8L11 3H5.5A2.5 2.5 0 0 0 3 5.5z M7.5 7.5h.01', group:'관리', order:85, href:'/taxonomy/',
  // 주인만 쓴다(보관함과 같은 방식). 에이전트에게 열려면 account_area에 줄을 더한다
  ownerOnly:true, accessArea:'dashboard',
  module:() => import('./taxonomy.js'),
  mount:(mod, ctx) => mod.mountTaxonomy(ctx),
};
