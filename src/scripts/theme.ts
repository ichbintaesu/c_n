(() => {
  const key = 'untitled:theme:v1';
  const system = window.matchMedia('(prefers-color-scheme: dark)');
  const readPreference = () => {
    try {
      const value = localStorage.getItem(key);
      return value === 'light' || value === 'dark' ? value : null;
    } catch {
      return null;
    }
  };
  const state = { preference: readPreference() };

  const apply = () => {
    const theme = state.preference ?? (system.matches ? 'dark' : 'light');
    const dark = theme === 'dark';
    document.documentElement.dataset.theme = theme;
    document.querySelectorAll('meta[name="theme-color"]').forEach((meta) => {
      meta.setAttribute('content', dark ? '#181818' : '#ffffff');
    });
    document.querySelector('meta[name="color-scheme"]')?.setAttribute('content', theme);
    document.querySelectorAll('[data-theme-toggle]').forEach((button) => {
      button.setAttribute('aria-pressed', String(dark));
      button.setAttribute('title', dark ? 'ライトモードに切り替える' : 'ダークモードに切り替える');
      button.removeAttribute('hidden');
    });
  };

  apply();
  document.addEventListener('DOMContentLoaded', apply, { once: true });
  document.addEventListener('click', (event) => {
    if (!(event.target instanceof Element) || !event.target.closest('[data-theme-toggle]')) return;
    state.preference = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    try {
      localStorage.setItem(key, state.preference);
    } catch {}
    apply();
  });
  system.addEventListener('change', () => {
    if (state.preference === null) apply();
  });
  window.addEventListener('storage', (event) => {
    if (event.key !== key && event.key !== null) return;
    state.preference = readPreference();
    apply();
  });
})();
