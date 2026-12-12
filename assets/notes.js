(() => {
  'use strict';
  const filters = document.querySelector('#note-filters');
  const list = document.querySelector('#note-list');
  if (!filters || !list) return;
  const search = document.querySelector('#note-search');
  const category = document.querySelector('#note-category');
  const sort = document.querySelector('#note-sort');
  const reset = document.querySelector('#note-reset');
  const count = document.querySelector('#note-count');
  const empty = document.querySelector('#note-empty');
  const normalize = value => value.normalize('NFKC').toLocaleLowerCase('ko');
  const notes = Array.from(list.querySelectorAll('[data-note]'), (node, order) => ({
    node,
    order,
    category: node.dataset.category,
    date: node.dataset.date,
    words: normalize(Array.from(node.querySelectorAll('[data-title], [data-summary]'), part => part.textContent).join(' '))
  }));
  if (!notes.length) return;

  const topics = [...new Set(notes.map(note => note.category).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'ko'));
  for (const topic of topics) category.add(new Option(topic, topic));
  let currentOrder;
  const loadURL = () => {
    const state = new URLSearchParams(window.location.search);
    search.value = state.get('q') || '';
    category.value = topics.includes(state.get('topic')) ? state.get('topic') : '';
    sort.value = state.get('sort') === 'old' ? 'old' : 'new';
  };
  const render = (syncURL = true) => {
    const terms = normalize(search.value.trim()).split(/\s+/).filter(Boolean);
    const topic = category.value;
    const oldest = sort.value === 'old';
    if (oldest !== currentOrder) {
      const sorted = [...notes].sort((a, b) => (
        oldest ? a.date.localeCompare(b.date) : b.date.localeCompare(a.date)
      ) || a.order - b.order);
      for (const note of sorted) list.append(note.node);
      currentOrder = oldest;
    }
    let visible = 0;
    for (const note of notes) {
      const match = (!topic || note.category === topic) && terms.every(term => note.words.includes(term));
      note.node.hidden = !match;
      if (match) visible++;
    }
    count.textContent = visible === notes.length ? `글 ${visible}개` : `${notes.length}개 중 ${visible}개 표시`;
    empty.hidden = visible !== 0;
    if (syncURL) {
      const url = new URL(window.location.href);
      for (const [key, value] of [['q', search.value.trim()], ['topic', topic], ['sort', oldest ? 'old' : '']]) {
        if (value) url.searchParams.set(key, value);
        else url.searchParams.delete(key);
      }
      if (url.href !== window.location.href) history.replaceState(history.state, '', url);
    }
  };
  loadURL();
  search.addEventListener('input', () => render());
  category.addEventListener('change', () => render());
  sort.addEventListener('change', () => render());
  filters.addEventListener('submit', event => { event.preventDefault(); render(); });
  reset.addEventListener('click', () => { filters.reset(); render(); search.focus(); });
  window.addEventListener('popstate', () => { loadURL(); render(false); });
  render(false);
  filters.hidden = false;
})();
