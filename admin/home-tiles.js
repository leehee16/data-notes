// 메인 홈 카드 목록. 홈(Next)과 작업공간 홈 관리가 같이 읽는다.
// key는 home_pins.tile_key에 그대로 저장되므로 바꾸면 기존 고정이 풀린다.
export const homeTiles = [
  {key:'clipboard', name:'클립보드 AI 정리', href:'/clipboard/', size:'wide'},
  {key:'timeline', name:'타임라인', href:'/timeline/', size:'tall'},
  {key:'parcels', name:'택배 추적', href:'/parcels/'},
  {key:'items', name:'물건', href:'/items/'},
  {key:'collection', name:'데이터 수집 관제', href:'/collection/'},
  {key:'notes', name:'글', href:'/notes/'},
  {key:'garden', name:'기록 잔디', href:'/trackers/'},
];

// 저장된 고정 목록(행)에서 지금 있는 카드만 고정한 순서대로 돌려준다.
export function pinnedTiles(rows) {
  const byKey = new Map(homeTiles.map(tile => [tile.key, tile]));
  return (Array.isArray(rows) ? rows : [])
    .map(row => byKey.get(row?.tile_key))
    .filter(Boolean);
}
