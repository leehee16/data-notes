// 오른쪽 콘텐츠 칸. 글, LLM의 말, 프로젝트처럼 무엇이든 children으로 넣는다.
// 주소가 있는 콘텐츠는 app/(split)/ 아래에 페이지를 만들고 이 칸으로 감싸면 왼쪽 목록은 그대로 있고 이 칸만 바뀐다.
// home: 첫 화면. 좁은 화면에서는 목록만 보이므로 이 칸이 숨는다.
export default function Pane({home = false, children}) {
  return home
    ? <div className="pane pane-home">{children}</div>
    : <main className="pane" id="content" tabIndex="-1">{children}</main>;
}
