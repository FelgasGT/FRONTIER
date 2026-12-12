'use strict';

const cockpitLayouts = (() => {
  const layoutKey = 'frontier.cockpit-layout';
  const choices = ['panoramic', 'panoramic-green', 'panoramic-blue'];
  const normalize = value => choices.includes(value) ? value : choices[0];
  function saved() {
    try {
      const current = localStorage.getItem(layoutKey);
      const layout = normalize(current);
      if (current !== layout) save(layout);
      localStorage.removeItem('frontier.cockpit-style');
      return layout;
    } catch { return choices[0]; }
  }
  function apply(layout) {
    // All panoramic palettes share the same underlying instrument styles.
    document.documentElement.dataset.cockpit = 'claude';
    document.documentElement.dataset.cockpitLayout = normalize(layout);
  }
  function save(layout) {
    try { localStorage.setItem(layoutKey, normalize(layout)); } catch {}
  }

  return { saved, apply, save };
})();
