// Restore the saved desktop navigation state before the first paint.
(() => {
  const key = 'melodyVoiceStudentSidebarCollapsedV1';
  const desktop = window.matchMedia('(min-width:721px)');
  const root = document.documentElement;
  let saved = false;
  try { saved = localStorage.getItem(key) === '1'; } catch {}
  function setRootState() {
    root.classList.toggle('student-sidebar-compact', desktop.matches && saved);
    root.classList.toggle('student-sidebar-expanded', desktop.matches && !saved);
  }
  setRootState();
  function init() {
    const shell = document.querySelector('.student-app-shell');
    const toggle = shell?.querySelector('[data-sidebar-toggle]');
    if (!shell || !toggle) return;
    function apply() {
      setRootState();
      const collapsed = desktop.matches && saved;
      shell.classList.toggle('sidebar-is-collapsed', collapsed);
      shell.classList.toggle('sidebar-is-expanded', desktop.matches && !collapsed);
      const label = collapsed ? 'Vis meny' : 'Skjul meny';
      const translated = window.classroomTranslateText?.(label) || label;
      toggle.setAttribute('aria-expanded', String(!collapsed));
      toggle.setAttribute('aria-label', translated);
      toggle.title = translated;
      toggle.querySelector('path')?.setAttribute('d', collapsed ? 'm9 5 7 7-7 7' : 'm15 5-7 7 7 7');
    }
    apply();
    toggle.addEventListener('click', () => {
      if (!desktop.matches) return;
      saved = !saved;
      try { localStorage.setItem(key, saved ? '1' : '0'); } catch {}
      apply();
    });
    desktop.addEventListener('change', apply);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
  else init();
})();
