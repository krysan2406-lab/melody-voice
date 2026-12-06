(() => {
  const THEME_KEY = 'melodyVoiceClassroomTheme';
  const DEFAULT_THEME = 'light';

  function readStorage(key, fallback) {
    try {
      const value = localStorage.getItem(key);
      return value === null ? fallback : value;
    } catch {
      return fallback;
    }
  }

  function writeStorage(key, value) {
    try {
      localStorage.setItem(key, value);
      return true;
    } catch {
      return false;
    }
  }

  function applyTheme(theme) {
    const safeTheme = theme === 'dark' ? 'dark' : DEFAULT_THEME;
    document.documentElement.dataset.theme = safeTheme;
    document.querySelectorAll('[data-theme-choice]').forEach(button => {
      const selected = button.dataset.themeChoice === safeTheme;
      button.setAttribute('aria-pressed', String(selected));
    });
    const status = document.getElementById('themeStatus');
    if (status) {
      const message = safeTheme === 'dark'
        ? 'Mørkt tema er aktivert og lagret i denne nettleseren.'
        : 'Lyst tema er aktivert og lagret i denne nettleseren.';
      status.textContent = window.classroomTranslateText ? window.classroomTranslateText(message) : message;
    }
  }

  const savedTheme = readStorage(THEME_KEY, DEFAULT_THEME);
  applyTheme(savedTheme);

  document.querySelectorAll('[data-theme-choice]').forEach(button => {
    button.addEventListener('click', () => {
      const requestedTheme = button.dataset.themeChoice;
      const saved = writeStorage(THEME_KEY, requestedTheme);
      applyTheme(requestedTheme);
      const status = document.getElementById('themeStatus');
      if (status && !saved) {
        const message = 'Temaet er endret, men nettleseren tillater ikke lagring av valget.';
        status.textContent = window.classroomTranslateText ? window.classroomTranslateText(message) : message;
      }
    });
  });

  document.querySelectorAll('[data-pref-key]').forEach(input => {
    const storageKey = 'melodyVoiceClassroomPref_' + input.dataset.prefKey;
    const saved = readStorage(storageKey, input.checked ? 'true' : 'false');
    input.checked = saved === 'true';
    input.addEventListener('change', () => {
      writeStorage(storageKey, String(input.checked));
    });
  });

  window.addEventListener('storage', event => {
    if (event.key === THEME_KEY) applyTheme(event.newValue || DEFAULT_THEME);
  });
})();