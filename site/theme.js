(() => {
  'use strict';

  const system = window.matchMedia('(prefers-color-scheme: dark)');
  const root = document.documentElement;
  const themeColors = document.querySelectorAll('meta[name="theme-color"]');
  let preference;
  try {
    const saved = localStorage.getItem('findfolio-theme');
    if (saved === 'light' || saved === 'dark') preference = saved;
  } catch {
    // When storage is unavailable, the choice lasts for this page.
  }

  let toggle;
  function show() {
    const theme = preference ?? (system.matches ? 'dark' : 'light');
    root.dataset.theme = theme;
    for (const meta of themeColors) meta.content = theme === 'dark' ? '#171f38' : '#e4e9f4';
    toggle?.setAttribute('aria-label', `Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`);
  }

  show();
  system.addEventListener('change', show);
  document.addEventListener('DOMContentLoaded', () => {
    toggle = document.getElementById('theme-toggle');
    show();
    toggle.hidden = false;
    toggle.addEventListener('click', () => {
      preference = root.dataset.theme === 'dark' ? 'light' : 'dark';
      show();
      try { localStorage.setItem('findfolio-theme', preference); } catch { /* Optional persistence. */ }
    });
  });
})();
