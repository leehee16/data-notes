// 프로덕트 팝업의 태그 탭: 찾고, 누르면 붙이거나 떼고, 없는 이름은 새로 붙인다.
import {el, searchBox} from '../../design/ui.js';
import {tagText} from '../../design/tag.js';
import {matchesWords, searchWords} from '../../search.js';
import {sameTag, tagNumbers, tagOrder} from '../../shared/purchase/purchases-model.js';
import {press} from './view-parts.js';

// data(): 지금 읽어 둔 것. shown(): 지금 열린 창의 상태(친 글, 태그의 차례). setTag(프로덕트, 이름, 붙일지)
export function tagsPanel(product, {tags, data, shown, setTag}) {
  const input = searchBox('태그'), names = el('div', null, 'buy-tags');
  shown().tags ??= tagOrder(data(), product, tags.list);
  const isOn = name => { const tag = tags.find(name); return Boolean(tag) && tagNumbers(data(), data().productById.get(product.id), tag).length > 0; };
  const add = () => {
    const name = shown().typed.trim();
    if (!name) return;
    if (!shown().tags.some(one => sameTag(one, name))) shown().tags.unshift(name);
    input.value = shown().typed = '';
    setTag(product, name, true);
    fill(); // 이미 붙어 있으면 바뀐 것이 없어 다시 그리지 않는다
  };
  const fill = () => {
    const typed = shown().typed.trim(), found = searchWords(typed);
    names.replaceChildren(
      ...typed && !shown().tags.some(one => sameTag(one, typed)) ? [press(`‘${typed}’ 추가`, 'ui-option', 'tag-add', add)] : [],
      ...shown().tags.filter(name => matchesWords([name], found)).map(name => {
        const one = press(tagText(name), 'ui-tag', 'tag ' + name, () => setTag(product, name, !isOn(name)));
        one.setAttribute('aria-pressed', String(isOn(name)));
        return one;
      }));
  };
  input.classList.add('buy-typing');
  input.placeholder = '태그 검색 또는 추가';
  input.setAttribute('aria-label', input.placeholder);
  input.maxLength = 40;
  input.value = shown().typed ??= '';
  input.dataset.mark = 'tag-name';
  input.addEventListener('input', () => { shown().typed = input.value; fill(); });
  input.addEventListener('keydown', event => { if (event.key === 'Enter' && !event.isComposing) { event.preventDefault(); add(); } });
  shown().fill = fill;
  fill();
  return [input, names];
}
