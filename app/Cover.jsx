// 표지: 정사각형 그림이고 위쪽 절반은 제목 자리다. 넓은 카드에서는 그림을 오른쪽에 두고, 맨 윗부분을 크게 늘려 바탕색으로 쓴다.
export function Cover({src}) {
  return <>
    <img className="cover-ground" src={src} alt="" aria-hidden="true"/>
    <img className="cover-art" src={src} alt="" aria-hidden="true"/>
  </>;
}
