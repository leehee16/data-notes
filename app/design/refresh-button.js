import { tip } from './tip.js';
// Reuses the design-system button and Lucide's Refresh CW glyph (icons/LUCIDE-LICENSE).
export function createRefreshButton(label) {
  const element = document.createElement('button');
  element.type = 'button';
  element.className = 'button button-icon button-refresh';
  element.setAttribute('aria-label', label);
  const icon = document.createElement('span');
  icon.className = 'button-refresh-icon';
  icon.setAttribute('aria-hidden', 'true');
  element.append(icon);
  tip(element, label);
  element.addEventListener('click', event => {
    if (element.hasAttribute('data-busy')) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  });
  return {
    element,
    setBusy(busy) {
      element.toggleAttribute('data-busy', busy);
      // Keep keyboard focus during refresh. Suppress duplicate actions.
      element.setAttribute('aria-disabled', String(busy));
    },
  };
}
