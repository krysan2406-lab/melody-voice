// One mobile drawer contract for both account roles, independent of data loading.
(() => {
  const shell = document.querySelector('.app-shell');
  const sidebar = shell?.querySelector('.sidebar');
  const trigger = shell?.querySelector('.mobile-menu');
  if (!shell || !sidebar || !trigger) return;
  const mobile = matchMedia('(max-width:720px)');
  const backdrop = document.createElement('button');
  backdrop.type = 'button';
  backdrop.className = 'mv-mobile-backdrop';
  backdrop.tabIndex = -1;
  backdrop.setAttribute('aria-hidden', 'true');
  shell.append(backdrop);
  trigger.setAttribute('aria-controls', sidebar.id);
  const opened = () => mobile.matches && sidebar.classList.contains('is-open');
  function sync() {
    const open = opened();
    trigger.setAttribute('aria-expanded', String(open));
    sidebar.inert = mobile.matches && !open;
  }
  function close(restoreFocus = false) {
    sidebar.classList.remove('is-open');
    sync();
    if (restoreFocus) trigger.focus({ preventScroll:true });
  }
  // Capture the mobile toggle before page-specific legacy handlers. Desktop
  // collapse controls and their saved values are deliberately left alone.
  trigger.addEventListener('click', event => {
    if (!mobile.matches) return;
    event.stopImmediatePropagation();
    sidebar.classList.toggle('is-open');
    sync();
  }, true);
  backdrop.addEventListener('click', () => close(true));
  sidebar.addEventListener('click', event => {
    if (opened() && event.target.closest('a')) close();
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && opened() && !document.querySelector('dialog[open]')) close(true);
  });
  mobile.addEventListener('change', () => close());
  new MutationObserver(sync).observe(sidebar, { attributes:true, attributeFilter:['class'] });
  sync();
})();
