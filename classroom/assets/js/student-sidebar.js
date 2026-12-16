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
    // Derive the current page from the URL, never from a clicked/transient item.
    // A dashboard deep link without a dedicated menu item still selects Oversikt.
    const links = [...shell.querySelectorAll('.sidebar .nav-link:not(.signout-link)')];
    const normalizePath = path => path.replace(/\/$/, '').replace(/\.html$/i, '');
    function updateCurrentLink() {
      for (const link of links) {
        if (link.getAttribute("aria-labelledby") === "student-nav-label-3") {
          link.href = "./student-lesson-room.html";
        }
      }
      const page = normalizePath(location.pathname);
      const matches = links.filter(link => normalizePath(new URL(link.href).pathname) === page);
      const current = matches.find(link => new URL(link.href).hash === location.hash) ||
        matches.find(link => new URL(link.href).hash === '#overview') || matches[0];
      // The lesson room has its own layout; retain the server-rendered selection
      // for any later page that uses a different URL format.
      if (!current) return;
      for (const link of links) {
        const selected = link === current;
        link.classList.toggle('is-active', selected);
        if (selected) link.setAttribute('aria-current', 'page');
        else link.removeAttribute('aria-current');
      }
    }
    updateCurrentLink();
    window.addEventListener('hashchange', updateCurrentLink);
    window.addEventListener('pageshow', updateCurrentLink);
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
