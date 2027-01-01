// 분류 편집기: 흩어진 태그·카테고리·에픽을 한 화면에서 보고 고치고 합치고 지운다.
// 목록 화면은 글·프로덕트 화면의 관리 창과 같은 것(design/name-list.js)이고, 탭마다 원천 테이블을 적는다.
import {card, page, pageHead} from '../../design/ui.js';
import {createNotice} from '../../design/notice.js';
import {nameList} from '../../design/name-list.js';
import {taxonomyLists} from './lists.js';

export function mountTaxonomy({client}) {
  const stop = new AbortController();
  const element = page({className:'taxonomy'});
  const notice = createNotice(element);
  const box = card(null, {className:'ui-card-flat'});
  let panel = null;
  const lists = taxonomyLists(client, {signal:stop.signal, redraw:() => panel.draw()});
  panel = nameList({title:'분류', notice, lists, inline:true});
  box.append(panel.element);
  element.append(pageHead('분류 편집기').element, box);
  panel.show();
  return {element, dispose() { stop.abort(); }};
}
