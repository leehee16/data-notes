// 구매 화면에서 답하는 것들: 인식, 배지, 구분, 카테고리, 이름, 소유, 별칭, 태그, 받음, 메모, 물건 수, 나누기, 프로덕트 바꾸기.
// 화면에 먼저 보이고(읽어 둔 것을 고친다) 창구나 표에 적는다. 보내는 차례와 되돌리기는 save-queue.js
import {SAME, canSplit, pieces, kindText, setCategory, setItemCount, setKind, setReceived, tabOf, tagNumber, tagNumbers} from '../../shared/purchase/purchases-model.js';

// data() · kept(): 지금 읽어 둔 것과 줄의 자리. latest(): 창구의 마지막 답. shown(): 지금 열린 창의 상태. open(창) · paint(): 창을 열고 다시 그리기. redraw(): 화면 다시 그리기
// box: 목록 카드. sheet: 창
export function purchaseActions({queue, categories, aliases, tags, notice, data, kept, latest, shown, open, paint, redraw, box, sheet}) {
  const {send, record, remember, save} = queue;
  const key = line => ({order_id:line.order_id, line_no:line.line_no});
  // 누른 줄은 탭을 바꿀 때까지 제자리에 있다. 제외하면 배지도 없어진다
  function markRecognized(line, on) {
    if (!kept().stay.has(line.id)) kept().stay.set(line.id, tabOf(line));
    line.recognized = on;
    if (line.confirmed) line.confirmed = false;
    return {...key(line), recognized:on ? null : false};
  }
  function setRecognized(line, on) {
    save(on ? '다시 인식했어요' : '제외했어요', [markRecognized(line, on)]);
    redraw();
  }
  // 주문 통째로. DB에는 상품마다 적고 되돌리기는 한 번이다
  function setOrder(lines, on) {
    save(on ? '주문을 다시 인식했어요' : '주문을 제외했어요', lines.filter(line => line.recognized !== on).map(line => markRecognized(line, on)));
    redraw();
  }
  // 붙이면 창구가 지금 보이는 이름, 카테고리, 구분, 소유도 직접 답한 것으로 적는다
  function setBadge(line, on) {
    line.confirmed = on;
    kept().stay.delete(line.id);
    save(on ? '내 배지를 붙였어요' : '배지를 뗐어요', [{...key(line), recognized:on || null}]);
    redraw();
  }
  function chooseKind(product, kind) {
    if (product.kind === kind) return;
    setKind(product, kind);
    save(`${kindText(kind)}로 정했어요`, [{product:product.id, kind}]);
    redraw();
  }
  function chooseCategory(product, category) {
    const next = [product.input_category, product.base_category].includes(category) ? null : category;
    setCategory(product, next);
    save(next ? `${categories.text(category)}에 넣었어요` : '처음 카테고리로 돌렸어요', [{product:product.id, category:next}]);
    redraw();
  }
  // 카테고리를 만들고 이 프로덕트에 붙인다. 되돌리면 둘 다 없던 일이 된다.
  // 창구가 두 번 답하기까지 십몇 초가 걸려, 누르자마자 만든 것이 골라진 화면을 임시 값으로 먼저 보인다. 안 되면 적던 화면으로 돌아간다
  let making = 0;
  // 위 갈래(parent)가 없으면 원본에 바로 만들고 붙인다. 이때 되돌리기는 붙인 것만 되돌리고 카테고리는 남는다(지우기는 관리 창)
  async function addTop(name) {
    const {data:key, error} = await categories.names.add(name).abortSignal(AbortSignal.timeout(10000));
    if (error) { if (error.code === '23505') notice.bad('이미 있는 카테고리예요.'); throw error; }
    return key;
  }
  function createCategory(typed, parent) {
    const view = shown(), {product} = data().lineById.get(view.line), name = typed.trim();
    if (!name) return false;
    const temp = 'my-making-' + ++making, chosen = {view:'product', tab:'category', line:view.line};
    categories.hold(temp, name, parent);
    setCategory(product, temp);
    const put = category => ['save', {answers:[{product:product.id, category}]}];
    record(`${name}에 넣었어요`, parent ? [
      () => ['add_category', {name, parent}],
      (state, made) => { categories.take(made.categories); return put(made.category); },
    ] : [async () => put(await addTop(name))]).then(() => { if (shown() === chosen) paint(); }, () => { if (shown() === chosen) open(view); });
    open(chosen);
    sheet.body.scrollTop = 0;
    redraw();
    return true;
  }
  // 직접 만든 카테고리의 이름(원본 purchase.custom_category). 같은 갈래 바로 아래에 같은 이름이 있으면 고치지 않는다
  function renameCategory(key, value) {
    const name = value.trim(), before = categories.text(key);
    if (!name || name === before) return;
    if (categories.taken(key, name)) { notice.bad('그 아래에 같은 이름의 카테고리가 이미 있어요.'); return; }
    const put = next => send(async () => {
      await categories.renameOwn(key, next);
      return latest();
    }).then(redraw, () => {});
    put(name);
    remember({text:'이름을 바꿨어요', back() { put(before); }});
  }
  // 비우고 저장하면 규칙이 만든 처음 이름으로 돌아간다
  function rename(product, typed) {
    const name = typed.trim() || null;
    sheet.close();
    if (name === product.name) return;
    product.name = name ?? product.name;
    save(name ? '이름을 바꿨어요' : '처음 이름으로 돌렸어요', [{product:product.id, name}]);
    redraw();
  }
  function setOwned({id}, owned) {
    const thing = data().thingById.get(id);
    if (!thing) return;
    Object.assign(thing, {owned, owned_by:'input'});
    save(owned ? '소유를 켰어요' : '소유를 껐어요', [{thing:thing.id, owned}]);
    redraw();
  }
  // 비우면 다시 프로덕트명을 따라간다
  function setAlias({id}, typed) {
    const thing = data().thingById.get(id), alias = typed.trim() || null, before = thing?.alias ?? null;
    if (!thing || alias === before) return;
    const put = value => {
      const shown = data().thingById.get(id);
      if (shown) shown.alias = value;
      send(async () => { await aliases.set(id, value); return latest(); }).catch(() => {});
    };
    put(alias);
    remember({text:alias ? '별칭을 저장했어요' : '별칭을 지웠어요', back() { put(before); redraw(); }});
  }
  function setTag({id}, typed, on) {
    const product = data().productById.get(id); // 저장이 끝나면 data가 새것이 된다
    if (!product) return;
    const tag = tags.find(typed), name = tag?.name ?? typed, now = tag ? tagNumbers(data(), product, tag) : [];
    if (on === now.length > 0) return;
    const numbers = on ? [tagNumber(data(), product)] : now;
    const put = value => {
      tags.put(numbers, name, value);
      send(async () => { await tags.save(numbers, name, value); return latest(); }).catch(() => {});
    };
    put(on);
    remember({text:on ? `'${name}' 태그를 붙였어요` : `'${name}' 태그를 뺐어요`, back() { put(!on); redraw(); }});
    redraw();
  }
  // 한 상자에 담긴 다른 상품은 창구의 답이 와야 같이 바뀐다
  function receive(line, on) {
    setReceived(line, on);
    save(on ? '받았어요' : '오는 중으로 돌렸어요', [{...key(line), received:on || null}]);
    redraw();
  }
  function setMemo({id}, typed) {
    const line = data().lineById.get(id), memo = typed.trim() || null; // 저장이 끝나면 data가 새것이 된다
    if (!line || memo === (line.memo ?? null)) return;
    line.memo = memo;
    save(memo ? '메모를 저장했어요' : '메모를 지웠어요', [{...key(line), memo}]);
    redraw();
  }
  function setCount(line, count) {
    setItemCount(data(), line, count);
    save(`물건 ${pieces(line).toLocaleString('ko-KR')}개로 고쳤어요`, [{...key(line), item_count:count}]);
    redraw();
  }
  // 다시 계산해야 보이는 것. 끝날 때까지 다른 것을 누르지 못하게 한다
  async function slow(text, steps) {
    notice.busy('저장 중…');
    box.inert = sheet.body.inert = true;
    sheet.setBusy(true);
    try { await record(text, steps); await queue.saving; } catch { await queue.saving; } // 실패는 send가 알렸다
    box.inert = sheet.body.inert = false;
    sheet.setBusy(false);
    notice.clear('busy');
    sheet.close();
  }
  const splitStep = line => () => ['split', key(line)];
  const split = line => slow('나눴어요', [splitStep(line)]);
  function changeProduct(line, to) {
    const own = state => (state?.lines.find(x => x.order_id === line.order_id && x.line_no === line.line_no)?.product) ?? line.product.id;
    return slow('프로덕트를 바꿨어요', [...canSplit(line) ? [splitStep(line)] : [], state => ['same', {a:own(state), b:to.id, answer:SAME}]]);
  }
  return {setRecognized, setOrder, setBadge, chooseKind, chooseCategory, createCategory, renameCategory, rename, setOwned, setAlias, setTag, receive, setMemo, setCount, slow, split, changeProduct};
}
