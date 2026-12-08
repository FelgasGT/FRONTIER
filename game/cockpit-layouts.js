'use strict';

const cockpitLayouts = (() => {
  const layoutKey = 'frontier.cockpit-layout';
  const legacyKey = 'frontier.cockpit-style';
  const choices = ['classic', 'claude', 'panoramic', 'panoramic-green', 'panoramic-blue'];

  function saved() {
    try {
      const current = localStorage.getItem(layoutKey);
      if (choices.includes(current)) return current;
      if (!current) {
        const previous = localStorage.getItem(legacyKey);
        if (previous === 'classic' || previous === 'claude') return previous;
      }
    } catch {}
    return 'panoramic';
  }

  function apply(layout) {
    const root = document.documentElement;
    root.dataset.cockpit = layout === 'classic' ? 'classic' : 'claude';
    root.dataset.cockpitLayout = layout;
  }

  function save(layout) {
    try {
      localStorage.setItem(layoutKey, layout);
      localStorage.setItem(legacyKey, layout === 'classic' ? 'classic' : 'claude');
    } catch {}
  }

  return { saved, apply, save };
})();
