// 통합 검색: 사이드바의 돋보기 칸을 누르면 보던 화면 위에 팝업으로 열린다. 글, 테스크, 프로덕트를 한 번에 찾는다.
export default {
  key:'search', label:'통합 검색', group:null, order:0.5, href:'/search/', accessArea:'dashboard',
  // box: 메뉴 줄이 아니라 사이드바 위의 검색 칸으로 연다(admin/workspace.js). 따로 주소가 없어 match는 늘 거짓이다.
  box:true, match:() => false,
  popup:true, popupHeight:'32rem',
  icon:'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14z M16 16l4 4',
  module:() => import('./view.js'),
  mount:(mod, ctx) => mod.mountSearch(ctx),
};
