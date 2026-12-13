import './theme.css';
export const metadata = {title:'홈',icons:{icon:{url:'/data-notes/favicon.svg',type:'image/svg+xml',sizes:'any'}},description:'데이터 품질·SQL·실험을 다루는 작업 노트'};
export default function Layout({children}) {
  return <html lang="ko"><body>{children}<script type="module" src="/data-notes/brand-gaze.js" /></body></html>;
}
