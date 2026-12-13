import './theme.css';
export const metadata = {title:{default:'데이터 작업 노트',template:'%s · 데이터 작업 노트'},description:'데이터 품질·SQL·실험을 다루는 작업 노트'};
export default function Layout({children}) {
  return <html lang="ko"><body>{children}<script type="module" src="/data-notes/brand-gaze.js" /></body></html>;
}
