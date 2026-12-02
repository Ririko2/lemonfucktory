(() => {
  const root = document.documentElement;
  const preference = matchMedia('(prefers-color-scheme: dark)');
  const storageKey = 'lemon-syrup-site-theme';
  let selected;

  try {
    selected = localStorage.getItem(storageKey);
  } catch {
    // The system preference still works when storage is unavailable.
  }

  let toggle;
  function renderTheme() {
    const theme = selected || (preference.matches ? 'night' : 'day');
    root.dataset.theme = theme;
    if (toggle) {
      toggle.textContent = theme === 'night' ? '切换到昼间' : '切换到夜间';
    }
  }

  renderTheme();
  preference.addEventListener('change', renderTheme);
  document.addEventListener('DOMContentLoaded', () => {
    toggle = document.querySelector('[data-theme-toggle]');
    if (!toggle) return;
    renderTheme();
    toggle.hidden = false;
    toggle.addEventListener('click', () => {
      selected = root.dataset.theme === 'night' ? 'day' : 'night';
      renderTheme();
      try {
        localStorage.setItem(storageKey, selected);
      } catch {
        // The selected theme remains active for this page.
      }
    });
  });
})();
