import Link from 'next/link';
import Pane from './Pane';

export default function NotFound() {
  return <Pane><div className="reading"><h1>글을 찾을 수 없습니다</h1><p>주소가 바뀌었거나 공개를 멈춘 글입니다.</p><p><Link href="/">목록으로</Link></p></div></Pane>;
}
