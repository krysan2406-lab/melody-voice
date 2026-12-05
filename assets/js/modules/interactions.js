export function initVisualEffects() {
document.documentElement.classList.add('js');
  const revealItems = [...document.querySelectorAll('.reveal')];
  if ('IntersectionObserver' in window) {
    const revealObserver = new IntersectionObserver((entries) => {
      entries.forEach(entry => {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible');
        } else {
          entry.target.classList.remove('is-visible');
        }
      });
    }, { threshold: 0.12, rootMargin: '0px 0px -28px 0px' });
    revealItems.forEach(item => revealObserver.observe(item));
  } else {
    revealItems.forEach(item => item.classList.add('is-visible'));
  }
}

export function initAboutToggle() {
document.addEventListener('click', (event) => {
    const toggle = event.target.closest('.about-more-toggle');
    if (!toggle) return;
    const section = document.getElementById('about');
    const panel = document.getElementById('alonaBio');
    const willOpen = !section.classList.contains('is-expanded');
    section.classList.toggle('is-expanded', willOpen);
    panel.setAttribute('aria-hidden', String(!willOpen));
    document.querySelectorAll('.about-more-toggle').forEach(button => {
      button.setAttribute('aria-expanded', String(willOpen));
    });
  });
}
