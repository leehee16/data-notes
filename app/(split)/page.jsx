import Pane from './Pane';

export const metadata = {title: '홈', description: '호진이 공개한 글과 작업공간에서 만들어 쓰는 기능을 둘러보세요.'};

// 홈의 오른쪽 칸은 아직 비어 있다. 처음 보일 것이 정해지면 Pane 안에 넣는다.
export default function Home() {
  return <Pane home/>;
}
