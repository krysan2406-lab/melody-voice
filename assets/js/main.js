import { translations } from './translations.js';

(() => {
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
  const $ = (s) => document.querySelector(s);
  const $$ = (s) => [...document.querySelectorAll(s)];
  function applyLanguage(lang) {
    const t = translations[lang] || translations.no;
    document.documentElement.lang = lang;
    document.title = lang === 'no' ? 'Melody Voice | Sangundervisning i Oslo med Alona Krysan' : lang === 'uk' ? 'Melody Voice — Уроки вокалу в Осло' : 'Melody Voice — Уроки вокала в Осло';
    $$('.links a').forEach((el,i) => el.textContent = t.nav[i]);
    const languageCodes = {no:'NO',uk:'UA',ru:'RU'};
    const trigger = $('.language-trigger');
    if (trigger) trigger.innerHTML = `${languageCodes[lang] || 'NO'} <span class="language-chevron" aria-hidden="true"></span>`;
    $$('.language-menu [data-lang]').forEach(el => {
      const active = el.dataset.lang === lang;
      el.setAttribute('aria-current', active ? 'true' : 'false');
    });
    $$('.btn').forEach(el => { if (el.closest('header') || el.closest('.hero')) el.textContent = t.cta; });
    $('h1').innerHTML = t.heroTitle;
    $('.hero p').textContent = t.heroText;
    $('.actions .textlink').textContent = t.explore;
    $('.photo-note').textContent = t.photoNote;
    $('.quote h2').innerHTML = t.quote;
    $$('.stat span').forEach((el,i) => el.textContent = t.stats[i]);
    $('.about .kicker').textContent = t.aboutKicker;
    $('.about h2').innerHTML = t.aboutTitle;
    $('.about .copy p').textContent = t.aboutText;
    const aboutSection = $('#about');
    const isAboutOpen = aboutSection.classList.contains('is-expanded');
    const expandToggle = $('.about-expand');
    const collapseToggle = $('.about-collapse');
    if (expandToggle) { expandToggle.textContent = t.meet; expandToggle.setAttribute('aria-expanded', String(isAboutOpen)); }
    if (collapseToggle) { collapseToggle.textContent = t.meetClose; collapseToggle.setAttribute('aria-expanded', String(isAboutOpen)); }
    const aboutBio = $('.about-bio');
    if (aboutBio) aboutBio.textContent = t.aboutBio;
    const aboutBioPreview = $('.about-bio-preview');
    if (aboutBioPreview) aboutBioPreview.textContent = t.aboutBioPreview;
    $('#lessons .kicker').textContent = t.lessonsKicker;
    $('#lessons h2').innerHTML = t.lessonsTitle;
    $('#lessons [data-i18n-html="lessonsTitle"]').innerHTML = t.lessonsTitle;
    $$('#lessons [data-i18n]').forEach(el => { const key = el.dataset.i18n; if (t[key] !== undefined) el.textContent = t[key]; });
    $('#prices [data-i18n="pricesKicker"]').textContent = t.pricesKicker;
    $('#prices [data-i18n-html="pricesTitle"]').innerHTML = t.pricesTitle;
    $('#prices [data-i18n="pricesIntro"]').textContent = t.pricesIntro;
    $$('#prices [data-i18n]').forEach(el => { const key = el.dataset.i18n; if (t[key] !== undefined) el.textContent = t[key]; });
    $('#reviews .kicker').textContent = t.reviewsKicker;
    $('#reviews h2').innerHTML = t.reviewsTitle;
    $('#reviews [data-i18n="reviewsIntro"]').textContent = t.reviewsIntro;
    $$('#reviews [data-review]').forEach((el,i) => { if (t.reviewQuotes[i]) el.textContent = t.reviewQuotes[i]; });
    $$('#reviews .review-author').forEach((el,i) => { if (t.reviewAuthors[i]) el.textContent = t.reviewAuthors[i]; });
    $('#contact [data-i18n="contactKicker"]').textContent = t.contactKicker;
    $('#contact [data-i18n-html="contactTitle"]').innerHTML = t.contactTitle;
    $('#contact [data-i18n="contactText"]').textContent = t.contactText;
    $('#contact [data-i18n="contactEmailNote"]').textContent = t.contactEmailNote;
    $$('#bookingForm [data-i18n]').forEach(el => { const key = el.dataset.i18n; if (t[key] !== undefined) el.textContent = t[key]; });
    $$('#bookingForm [data-i18n-placeholder]').forEach(el => { const key = el.dataset.i18nPlaceholder; if (t[key] !== undefined) el.placeholder = t[key]; });
    $$('#bookingForm option[data-i18n]').forEach(el => { const key = el.dataset.i18n; if (t[key] !== undefined) el.textContent = t[key]; });
    const experienceSelect = $('#experience');
    if (experienceSelect) {
      const selected = experienceSelect.options[experienceSelect.selectedIndex];
      const valueEl = $('#experienceSelect .elegant-select-value');
      valueEl.textContent = selected ? selected.textContent : t.formChoose;
      valueEl.classList.toggle('has-value', !!experienceSelect.value);
      $$('#experienceSelect .elegant-select-option').forEach(option => {
        const nativeOption = experienceSelect.querySelector(`option[value="${option.dataset.value}"]`);
        if (nativeOption) option.textContent = nativeOption.textContent;
        option.setAttribute('aria-selected', String(option.dataset.value === experienceSelect.value));
      });
    }
    $('footer .foot > div > small').textContent = t.footerTag;
    const mapKicker = $('.studio-location-heading .kicker'); if (mapKicker) mapKicker.textContent = t.mapKicker;
    const mapTitle = $('.studio-location-heading h3'); if (mapTitle) mapTitle.innerHTML = t.mapTitle;
    const mapAddress = $('.studio-address'); if (mapAddress) mapAddress.textContent = t.mapAddress;
    const footerLocation = $('footer [data-i18n="footerLocation"]'); if (footerLocation) footerLocation.textContent = t.footerLocation;
    const social = $('.contact-social'); if (social) social.setAttribute('aria-label', t.socialLabel);
    const instagram = $('.contact-social a[href*="instagram"]'); if (instagram) instagram.setAttribute('aria-label', t.instagramLabel);
    const facebook = $('.contact-social a[href*="facebook"]'); if (facebook) facebook.setAttribute('aria-label', t.facebookLabel);
    const appleMaps = $('.map-secondary-link'); if (appleMaps) appleMaps.setAttribute('aria-label', t.appleMapsLabel);
    const footerLogo = $('.footer-logo'); if (footerLogo) footerLogo.setAttribute('aria-label', t.logoLabel);
    const mapFrame = $('.studio-map-frame iframe'); if (mapFrame) mapFrame.title = t.mapFrameTitle;
    const honeypotLabel = $('.form-honeypot label'); if (honeypotLabel && t.formHoneypot) honeypotLabel.firstChild.textContent = t.formHoneypot;
    $$('.visual img, .aboutvisual img').forEach((el,i) => el.alt = i === 0 ? t.imageAlt : t.teacherAlt);
    try { localStorage.setItem('melodyVoiceLanguage',lang); } catch(e) {}
  }
  const audienceItems = [...document.querySelectorAll('.audience-item')];
  const setAudiencePanel = (item, open) => {
    const trigger = item.querySelector('.audience-trigger');
    const panel = item.querySelector('.audience-panel');
    item.classList.toggle('is-open', open);
    trigger.setAttribute('aria-expanded', String(open));
    panel.setAttribute('aria-hidden', String(!open));
    panel.style.maxHeight = open ? `${panel.scrollHeight}px` : '0px';
  };
  audienceItems.forEach(item => {
    const trigger = item.querySelector('.audience-trigger');
    const panel = item.querySelector('.audience-panel');
    panel.style.maxHeight = '0px';
    trigger.addEventListener('click', () => {
      const shouldOpen = !item.classList.contains('is-open');
      audienceItems.forEach(other => setAudiencePanel(other, false));
      if (shouldOpen) setAudiencePanel(item, true);
    });
  });
  window.addEventListener('resize', () => {
    audienceItems.forEach(item => {
      if (item.classList.contains('is-open')) {
        const panel = item.querySelector('.audience-panel');
        panel.style.maxHeight = `${panel.scrollHeight}px`;
      }
    });
  });
  const experienceSelect = $('#experienceSelect');
  if (experienceSelect) {
    const nativeSelect = $('#experience');
    const trigger = experienceSelect.querySelector('.elegant-select-trigger');
    const menu = experienceSelect.querySelector('.elegant-select-menu');
    const valueLabel = experienceSelect.querySelector('.elegant-select-value');
    const options = () => [...experienceSelect.querySelectorAll('.elegant-select-option')];
    const closeMenu = (returnFocus = false) => {
      menu.hidden = true;
      experienceSelect.classList.remove('is-open');
      trigger.setAttribute('aria-expanded','false');
      if (returnFocus) trigger.focus();
    };
    const openMenu = () => {
      menu.hidden = false;
      experienceSelect.classList.add('is-open');
      trigger.setAttribute('aria-expanded','true');
      const current = options().find(option => option.dataset.value === nativeSelect.value) || options()[0];
      current?.focus();
    };
    const syncSelection = () => {
      const selected = nativeSelect.options[nativeSelect.selectedIndex];
      valueLabel.textContent = selected ? selected.textContent : '';
      valueLabel.classList.toggle('has-value', !!nativeSelect.value);
      options().forEach(option => option.setAttribute('aria-selected',String(option.dataset.value === nativeSelect.value)));
    };
    trigger.addEventListener('click', () => menu.hidden ? openMenu() : closeMenu());
    options().forEach((option,index) => {
      option.addEventListener('click', () => {
        nativeSelect.value = option.dataset.value;
        nativeSelect.dispatchEvent(new Event('change',{bubbles:true}));
        syncSelection();
        closeMenu(true);
      });
      option.addEventListener('keydown', event => {
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          event.preventDefault();
          const next = (index + (event.key === 'ArrowDown' ? 1 : -1) + options().length) % options().length;
          options()[next].focus();
        } else if (event.key === 'Escape') {
          event.preventDefault();
          closeMenu(true);
        } else if (event.key === 'Tab') {
          closeMenu();
        }
      });
    });
    trigger.addEventListener('keydown', event => {
      if (event.key === 'ArrowDown' || event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        openMenu();
      }
    });
    document.addEventListener('click', event => {
      if (!experienceSelect.contains(event.target) && !menu.hidden) closeMenu();
    });
    nativeSelect.addEventListener('change',syncSelection);
    syncSelection();
  }
  // Track hover only while the pointer is physically over the checkbox itself,
  // not over the surrounding consent label text.
  const consentCheckbox = document.querySelector('.form-consent input[type="checkbox"]');
  if (consentCheckbox) {
    const clearConsentPointerState = () => consentCheckbox.classList.remove('is-pointer-over');
    consentCheckbox.addEventListener('pointerenter', event => {
      if (event.pointerType !== 'touch') consentCheckbox.classList.add('is-pointer-over');
    });
    consentCheckbox.addEventListener('pointerleave', clearConsentPointerState);
    consentCheckbox.addEventListener('pointercancel', clearConsentPointerState);
    window.addEventListener('blur', clearConsentPointerState);
  }

  const bookingForm = $('#bookingForm');
  if (bookingForm) {
    bookingForm.addEventListener('submit', async event => {
      event.preventDefault();
      const status = $('#formStatus');
      const submit = bookingForm.querySelector('[type="submit"]');
      const lang = document.documentElement.lang || 'no';
      const t = translations[lang] || translations.no;
      const experience = $('#experience');
      if (experience && !experience.value) {
        const messages = {no:'Velg et alternativ.',uk:'Будь ласка, обери варіант.',ru:'Пожалуйста, выбери вариант.'};
        $('#experienceSelect .elegant-select-trigger').focus();
        $('#experienceSelect .elegant-select-trigger').setAttribute('aria-invalid','true');
        status.textContent = messages[lang] || messages.no;
        return;
      }
      $('#experienceSelect .elegant-select-trigger')?.removeAttribute('aria-invalid');
      if (!bookingForm.reportValidity()) return;
      submit.disabled = true;
      status.textContent = '';
      try {
        const formData = new FormData(bookingForm);
        const response = await fetch('/', {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams(formData).toString()
        });
        if (!response.ok) throw new Error('Submission failed');
        bookingForm.reset();
        status.textContent = t.formSuccess;
      } catch (error) {
        status.textContent = t.formError;
      } finally {
        submit.disabled = false;
      }
    });
  }
  const languageTrigger = $('.language-trigger');
  const languageMenu = $('.language-menu');
  function closeLanguageMenu() {
    if (!languageMenu || !languageTrigger) return;
    languageMenu.hidden = true;
    languageTrigger.setAttribute('aria-expanded','false');
  }
  if (languageTrigger && languageMenu) {
    languageTrigger.addEventListener('click',() => {
      const willOpen = languageMenu.hidden;
      languageMenu.hidden = !willOpen;
      languageTrigger.setAttribute('aria-expanded',String(willOpen));
    });
    $$('.language-menu [data-lang]').forEach(button => button.addEventListener('click',() => {
      applyLanguage(button.dataset.lang);
      closeLanguageMenu();
    }));
    document.addEventListener('click',event => {
      if (!event.target.closest('.languages')) closeLanguageMenu();
    });
    document.addEventListener('keydown',event => {
      if (event.key === 'Escape') closeLanguageMenu();
    });
  }
  let saved = 'no';
  try { saved = localStorage.getItem('melodyVoiceLanguage') || 'no'; } catch(e) {}

  applyLanguage(saved);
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
})();
