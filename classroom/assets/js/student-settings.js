(() => {
  const THEME = 'melodyVoiceClassroomTheme';
  const theme = document.getElementById('studentThemeSetting');
  const language = document.getElementById('studentLanguageSetting');
  const status = document.getElementById('studentSettingsStatus');
  const privacyStatus = document.getElementById('studentPrivacyStatus');
  if (!theme || !language) return;

  const tr = text => window.classroomTranslateText?.(text) || text;
  function announce(node, text, error = false) {
    node.hidden = false;
    node.dataset.error = String(error);
    // Keep the source text in Norwegian for the existing live translation observer.
    node.textContent = text;
  }
  function activeTheme() { return document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light'; }
  function activeLanguage() { return window.classroomCurrentLanguage?.() || 'no'; }
  function syncPreferences() {
    theme.value = activeTheme();
    language.value = activeLanguage();
    for (const field of [theme, language]) field.dispatchEvent(new Event('settings-sync'));
  }
  function setTheme(value) {
    const next = value === 'dark' ? 'dark' : 'light';
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem(THEME, next); return true; } catch { return false; }
  }
  function setLanguage(value) {
    const option = [...document.querySelectorAll('.language-menu [data-lang]')].find(item => item.dataset.lang === value);
    option?.click();
    try { return localStorage.getItem('melodyVoiceLanguage') === value; } catch { return false; }
  }
  theme.addEventListener('change', () => {
    const saved = setTheme(theme.value);
    announce(status, saved ? 'Innstillingene er lagret i denne nettleseren.' : 'Temaet er endret, men nettleseren tillater ikke lagring av valget.', !saved);
    syncPreferences();
  });
  language.addEventListener('change', () => {
    const saved = setLanguage(language.value);
    announce(status, saved ? 'Innstillingene er lagret i denne nettleseren.' : 'Kunne ikke lagre. Kontroller nettleserens lagringsinnstillinger.', !saved);
    syncPreferences();
  });
  window.addEventListener('classroom-language-change', syncPreferences);
  new MutationObserver(syncPreferences).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  syncPreferences();

  document.getElementById('exportStudentSettings').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify({ theme: activeTheme(), language: activeLanguage() }, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'melody-voice-student-settings.json';
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    announce(privacyStatus, 'Innstillingene er eksportert.');
  });
  document.getElementById('resetStudentSettings').addEventListener('click', () => {
    if (!window.confirm(tr('Tilbakestille tema og språk? Varslingsvalg og elevkonto endres ikke.'))) return;
    const themeSaved = setTheme('light');
    const languageSaved = setLanguage('no');
    syncPreferences();
    status.hidden = true;
    announce(privacyStatus, themeSaved && languageSaved ? 'Lokale innstillinger er tilbakestilt.' : 'Kunne ikke lagre. Kontroller nettleserens lagringsinnstillinger.', !(themeSaved && languageSaved));
  });

  // Same staged entry motion as the teacher settings; keep navigation highlighting
  // independent of motion preferences and respect deep links.
  const cards = [...document.querySelectorAll('.student-settings-wrap .settings-card')];
  const links = [...document.querySelectorAll('.settings-anchor-nav a')];
  function activate(id) {
    for (const link of links) {
      const current = link.hash === '#' + id;
      link.classList.toggle('is-current', current);
      if (current) link.setAttribute('aria-current', 'location');
      else link.removeAttribute('aria-current');
    }
  }
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  if ('IntersectionObserver' in window && !motion.matches) {
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) if (entry.isIntersecting) {
        entry.target.classList.remove('reveal-pending');
        entry.target.classList.add('reveal-visible');
        observer.unobserve(entry.target);
      }
    }, { threshold: 0.08, rootMargin: '0px 0px -35px 0px' });
    for (const card of cards) {
      if (card.getBoundingClientRect().bottom < 0) continue;
      card.classList.add('reveal-pending');
      observer.observe(card);
    }
    motion.addEventListener('change', () => {
      if (!motion.matches) return;
      observer.disconnect();
      cards.forEach(card => card.classList.remove('reveal-pending'));
    });
  }
  let frame = 0, navigationUntil = 0;
  function updateNavigation() {
    frame = 0;
    if (performance.now() < navigationUntil) return;
    const anchor = (document.querySelector('.topbar')?.getBoundingClientRect().height || 76) + 120;
    let selected = cards[0];
    for (const card of cards) if (card.getBoundingClientRect().top <= anchor) selected = card;
    if (scrollY > 1 && scrollY + innerHeight >= document.documentElement.scrollHeight - 4) selected = cards.at(-1);
    if (selected) activate(selected.id);
  }
  function queueNavigation() { if (!frame) frame = requestAnimationFrame(updateNavigation); }
  links.forEach(link => link.addEventListener('click', () => {
    activate(link.hash.slice(1));
    navigationUntil = performance.now() + (motion.matches ? 0 : 700);
    setTimeout(queueNavigation, 720);
  }));
  window.addEventListener('scroll', queueNavigation, { passive: true });
  window.addEventListener('resize', queueNavigation);
  window.addEventListener('hashchange', () => {
    const id = location.hash === '#language' ? 'appearance' : location.hash.slice(1);
    if (cards.some(card => card.id === id)) activate(id);
  });
  queueNavigation();
})();

// Animated select controls matching the teacher settings.
(()=>{let active=null;let serial=0;
function enhance(select){const wrap=document.createElement('div');wrap.className='mv-select';select.before(wrap);wrap.append(select);select.tabIndex=-1;select.setAttribute('aria-hidden','true');
const trigger=document.createElement('button');trigger.type='button';trigger.className='mv-select-trigger';trigger.setAttribute('aria-haspopup','listbox');trigger.setAttribute('aria-expanded','false');const label=document.createElement('span');if(select.name==='language')label.translate=false;trigger.append(label);trigger.insertAdjacentHTML('beforeend','<svg viewBox="0 0 24 24" fill="none" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>');wrap.append(trigger);
const menu=document.createElement('div');menu.className='mv-select-menu';menu.id='mv-settings-options-'+(++serial);menu.setAttribute('role','listbox');menu.hidden=true;document.body.append(menu);trigger.setAttribute('aria-controls',menu.id);let timer;
const sync=()=>{label.textContent=select.selectedOptions[0]?.textContent||'';trigger.disabled=select.disabled;const name=select.closest('label')?.childNodes;const caption=name?[...name].filter(n=>n.nodeType===3).map(n=>n.textContent.trim()).filter(Boolean).join(' '):'';trigger.setAttribute('aria-label',[caption,label.textContent].filter(Boolean).join(': '));};
function close(focus=false){if(active===api)active=null;trigger.setAttribute('aria-expanded','false');menu.classList.remove('is-open');clearTimeout(timer);timer=setTimeout(()=>{menu.hidden=true},280);if(focus)trigger.focus();}
function position(){const r=trigger.getBoundingClientRect();const below=innerHeight-r.bottom-12;const above=r.top-12;const up=below<180&&above>below;menu.style.width=r.width+'px';menu.style.left=r.left+'px';menu.style.maxHeight=Math.max(60,Math.min(320,up?above:below))+'px';menu.style.top=up?'auto':(r.bottom+6)+'px';menu.style.bottom=up?(innerHeight-r.top+6)+'px':'auto';}
function open(){if(active&&active!==api)active.close();clearTimeout(timer);sync();menu.replaceChildren();[...select.options].forEach((o,i)=>{const b=document.createElement('button');b.type='button';b.className='mv-select-option';b.setAttribute('role','option');b.setAttribute('aria-selected',String(i===select.selectedIndex));b.disabled=o.disabled;const t=document.createElement('span');if(select.name==='language')t.translate=false;t.textContent=o.textContent;const mark=document.createElement('span');mark.textContent=i===select.selectedIndex?'✓':'';b.append(t,mark);b.addEventListener('click',()=>{select.selectedIndex=i;select.dispatchEvent(new Event('input',{bubbles:true}));select.dispatchEvent(new Event('change',{bubbles:true}));sync();close(true)});menu.append(b)});menu.hidden=false;position();active=api;trigger.setAttribute('aria-expanded','true');requestAnimationFrame(()=>{if(active===api)menu.classList.add('is-open')});(menu.querySelector('[aria-selected=true]:not(:disabled)')||menu.querySelector('button:not(:disabled)'))?.focus({preventScroll:true});}
const api={close,position,wrap,menu};trigger.addEventListener('click',()=>active===api?close(true):open());trigger.addEventListener('keydown',e=>{if(['ArrowDown','ArrowUp'].includes(e.key)){e.preventDefault();open()}});menu.addEventListener('keydown',e=>{const items=[...menu.querySelectorAll('button:not(:disabled)')];const i=items.indexOf(document.activeElement);if(e.key==='Escape'){e.preventDefault();close(true)}else if(e.key==='Tab'){close(true)}else if(['ArrowDown','ArrowUp','Home','End'].includes(e.key)){e.preventDefault();items[e.key==='Home'?0:e.key==='End'?items.length-1:(i+(e.key==='ArrowDown'?1:-1)+items.length)%items.length]?.focus()}});select.addEventListener('change',sync);select.addEventListener('settings-sync',sync);new MutationObserver(sync).observe(select,{subtree:true,childList:true,characterData:true,attributes:true});sync();window.addEventListener('load',sync,{once:true});}
document.querySelectorAll('.student-settings-wrap select').forEach(enhance);document.addEventListener('pointerdown',e=>{if(active&&!active.wrap.contains(e.target)&&!active.menu.contains(e.target))active.close()});window.addEventListener('resize',()=>active?.position());window.addEventListener('scroll',()=>active?.position(),true);
})();

