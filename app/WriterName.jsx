import {badgeBox, badgeDrawing} from './design/badges.js';

// 배지와 이름. 작업공간에서는 design/badges.js의 writerName이 같은 것을 만든다.
export default function WriterName({name, badge}) {
  const drawing = badgeDrawing(badge);
  return <>{drawing && <svg className="writer-badge" viewBox={badgeBox} aria-hidden="true" focusable="false" dangerouslySetInnerHTML={{__html:drawing}}/>}{name}</>;
}
