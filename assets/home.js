(() => {
  'use strict';
  const group = document.querySelector('.vh-chips');
  if (!group) return;
  const chips = [...group.querySelectorAll('[data-topic]')];
  const banners = [...document.querySelectorAll('[data-banner]')];
  const cards = [...document.querySelectorAll('[data-topic-card]')];
  const select = (topic) => {
    for (const chip of chips) chip.setAttribute('aria-pressed', String(chip.dataset.topic === topic));
    for (const banner of banners) banner.hidden = banner.dataset.banner !== (topic || banners[0]?.dataset.banner);
    for (const card of cards) card.hidden = Boolean(topic && card.dataset.topicCard !== topic);
  };
  for (const chip of chips) chip.addEventListener('click', () => select(chip.dataset.topic));
  group.hidden = false;
})();
