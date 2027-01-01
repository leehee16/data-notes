import { el, icon, searchBox } from '../../design/ui.js';
import { writerName } from '../../design/badges.js';
import { tagText } from '../../design/tag.js';
import { readModes } from './read-logic.js';
import { tagChoices } from './list-filters.js';

// 팝업이 다시 그려져도 검색칸과 선택 버튼의 초점을 잃지 않는다.
export function createListFilterView({onTag, onWriter, onStatus, onRemove, onClear}) {
  const tags = el('div', null, 'draft-tag-filter'), tagSearch = searchBox('태그');
  const tagList = el('div', null, 'draft-filter-options'), tagEmpty = el('p', '일치하는 태그가 없어요.', 'ui-empty');
  const more = el('button', '더 보기', 'ui-text'); more.type = 'button'; more.setAttribute('aria-expanded', 'false');
  tags.append(tagSearch, tagList, tagEmpty, more);
  const writers = el('div', null, 'draft-filter-options');
  const states = el('div', null, 'draft-filter-options');
  const active = el('div', null, 'draft-active-filters'); active.setAttribute('aria-label', '적용된 필터');
  const nodes = new Map();
  let posts = [], selected = [], writerRows = [], writer = '', status = 'all', counts = {}, expanded = false;
  function place(parent, children) {
    if (children.length !== parent.children.length || children.some((node, i) => node !== parent.children[i])) parent.replaceChildren(...children);
  }
  function option(key, value, label, pressed, pick, count, look = 'ui-option') {
    let node = nodes.get(key);
    if (!node) {
      node = el('button', null, look + ' draft-filter-option'); node.type = 'button'; node.dataset.value = value;
      node.addEventListener('click', () => node.pick?.()); nodes.set(key, node);
    }
    node.pick = () => pick(value);
    node.replaceChildren(label, ...(count === undefined ? [] : [el('span', `(${count})`, 'draft-filter-count')]));
    node.setAttribute('aria-pressed', String(pressed));
    return node;
  }
  function drawTags() {
    const result = tagChoices(posts, {query:tagSearch.value, selected, expanded});
    place(tagList, result.items.map(({value, count}) => option('tag:' + value, value, tagText(value), selected.includes(value), onTag, count, 'ui-tag')));
    more.hidden = !result.hasMore && !expanded;
    more.textContent = expanded ? '접기' : '더 보기'; more.setAttribute('aria-expanded', String(expanded));
    tagEmpty.hidden = Boolean(result.items.length);
  }
  tagSearch.addEventListener('input', () => { expanded = false; drawTags(); });
  more.addEventListener('click', () => { expanded = !expanded; drawTags(); });
  function set({tagPosts, tags:nextTags, writers:nextWriters, writer:nextWriter, status:nextStatus, counts:nextCounts}) {
    posts = tagPosts; selected = nextTags; writerRows = nextWriters; writer = nextWriter; status = nextStatus; counts = nextCounts;
    drawTags();
    const choices = [...writerRows];
    if (writer && !choices.some(row => row.value === writer || row.name === writer)) choices.push({value:writer, name:writer, count:0});
    place(writers, [option('writer:', '', '전체', !writer, onWriter), ...choices.map(row =>
      option('writer:' + row.value, row.value, writerName(row.name, row.badge), writer === row.value || writer === row.name, onWriter, row.count))]);
    place(states, readModes.map(([value, label]) => option('status:' + value, value, label, status === value, onStatus, value === 'all' ? undefined : counts[value] ?? 0)));
  }
  function setActive(entries) {
    const currentFocus = document.activeElement;
    const focusedKey = currentFocus?.dataset?.filterKey;
    const children = entries.map(({key, label, writer:by, tag}) => {
      const node = el('button', null, (tag ? 'ui-tag' : 'ui-chip') + ' draft-active-filter'); node.type = 'button'; node.dataset.filterKey = key;
      node.setAttribute('aria-label', `${label} 필터 해제`);
      node.append(by ? writerName(label, by.badge) : label, icon('close'));
      node.addEventListener('click', () => onRemove(key));
      return node;
    });
    if (entries.length) {
      const clear = el('button', 'Clear all', 'ui-text'); clear.type = 'button'; clear.dataset.filterKey = 'clear';
      clear.setAttribute('aria-label', '모든 검색과 필터 해제'); clear.addEventListener('click', onClear); children.push(clear);
    }
    active.replaceChildren(...children); active.hidden = !entries.length;
    if (focusedKey && active.contains(currentFocus) === false && currentFocus?.parentElement === null) {
      const next = children.find(node => node.dataset.filterKey === focusedKey) ?? children[0];
      next?.focus({preventScroll:true});
    }
  }
  return {tags, writers, states, active, set, setActive};
}
