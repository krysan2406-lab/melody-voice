import { translations } from '../translations.js';

const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];

function setText(selector, value) {
  const element = $(selector);
  if (element && typeof value === 'string') element.textContent = value;
}

function setHTML(selector, value) {
  const element = $(selector);
  if (element && typeof value === 'string') element.innerHTML = value;
}

function setMeta(selector, value) {
  const element = $(selector);
  if (element && typeof value === 'string') element.setAttribute('content', value);
}

export function initLanguage() {
  const languageTrigger = $('.language-trigger');
  const languageMenu = $('.language-menu');

  function closeLanguageMenu() {
    if (!languageMenu || !languageTrigger) return;
    languageMenu.hidden = true;
    languageTrigger.setAttribute('aria-expanded', 'false');
  }

  function applyLanguage(requestedLanguage) {
    const lang = Object.prototype.hasOwnProperty.call(translations, requestedLanguage)
      ? requestedLanguage
      : 'no';
    const t = translations[lang];

    document.documentElement.lang = lang;
    document.title = t.pageTitle;
    setMeta('meta[name="description"]', t.pageDescription);
    setMeta('meta[property="og:title"]', t.pageTitle);
    setMeta('meta[property="og:description"]', t.pageDescription);
    setMeta('meta[name="twitter:title"]', t.pageTitle);
    setMeta('meta[name="twitter:description"]', t.pageDescription);

    // Global translation pass: every annotated element is updated no matter
    // which section it belongs to. Missing optional elements never stop the page.
    $$('[data-i18n]').forEach((element) => {
      const value = t[element.dataset.i18n];
      if (typeof value === 'string') element.textContent = value;
    });
    $$('[data-i18n-html]').forEach((element) => {
      const value = t[element.dataset.i18nHtml];
      if (typeof value === 'string') element.innerHTML = value;
    });
    $$('[data-i18n-placeholder]').forEach((element) => {
      const value = t[element.dataset.i18nPlaceholder];
      if (typeof value === 'string') element.setAttribute('placeholder', value);
    });
    $$('[data-i18n-aria-label]').forEach((element) => {
      const value = t[element.dataset.i18nAriaLabel];
      if (typeof value === 'string') element.setAttribute('aria-label', value);
    });
    $$('[data-i18n-title]').forEach((element) => {
      const value = t[element.dataset.i18nTitle];
      if (typeof value === 'string') element.setAttribute('title', value);
    });
    $$('[data-i18n-alt]').forEach((element) => {
      const value = t[element.dataset.i18nAlt];
      if (typeof value === 'string') element.setAttribute('alt', value);
    });

    // Navigation and controls that use arrays or generated markup.
    $$('.links a').forEach((element, index) => {
      if (t.nav[index]) element.textContent = t.nav[index];
    });
    const languageCodes = { no: 'NO', uk: 'UA', ru: 'RU' };
    if (languageTrigger) {
      languageTrigger.innerHTML = `${languageCodes[lang]} <span class="language-chevron" aria-hidden="true"></span>`;
      languageTrigger.setAttribute('aria-label', t.languageTriggerLabel);
    }
    $$('.language-menu [data-lang]').forEach((element) => {
      element.setAttribute('aria-current', String(element.dataset.lang === lang));
    });
    setText('.header-cta', t.cta);
    setText('.hero .actions .btn', t.cta);
    setText('.hero .actions .textlink', t.explore);

    $$('.stat span').forEach((element, index) => {
      if (t.stats[index]) element.textContent = t.stats[index];
    });
    $$('#reviews [data-review]').forEach((element, index) => {
      if (t.reviewQuotes[index]) element.textContent = t.reviewQuotes[index];
    });
    $$('#reviews .review-author').forEach((element, index) => {
      if (t.reviewAuthors[index]) element.textContent = t.reviewAuthors[index];
    });

    // Keep the custom experience selector synchronized with translated options.
    const experienceSelect = $('#experience');
    const visibleExperienceValue = $('#experienceSelect .elegant-select-value');
    if (experienceSelect && visibleExperienceValue) {
      const selected = experienceSelect.options[experienceSelect.selectedIndex];
      visibleExperienceValue.textContent = selected ? selected.textContent : t.formChoose;
      visibleExperienceValue.classList.toggle('has-value', Boolean(experienceSelect.value));
      $$('#experienceSelect .elegant-select-option').forEach((option) => {
        const nativeOption = experienceSelect.querySelector(`option[value="${option.dataset.value}"]`);
        if (nativeOption) option.textContent = nativeOption.textContent;
        option.setAttribute('aria-selected', String(option.dataset.value === experienceSelect.value));
      });
    }

    // This label contains an input: update its text node without removing the field.
    const honeypotLabel = $('.form-honeypot label');
    if (honeypotLabel && honeypotLabel.firstChild && t.formHoneypot) {
      honeypotLabel.firstChild.textContent = t.formHoneypot;
    }

    try {
      localStorage.setItem('melodyVoiceLanguage', lang);
    } catch (error) {
      // The selected language still applies if browser storage is unavailable.
    }
  }

  if (languageTrigger && languageMenu) {
    languageTrigger.addEventListener('click', () => {
      const willOpen = languageMenu.hidden;
      languageMenu.hidden = !willOpen;
      languageTrigger.setAttribute('aria-expanded', String(willOpen));
    });

    $$('.language-menu [data-lang]').forEach((button) => {
      button.addEventListener('click', () => {
        applyLanguage(button.dataset.lang);
        closeLanguageMenu();
      });
    });

    document.addEventListener('click', (event) => {
      if (!event.target.closest('.languages')) closeLanguageMenu();
    });
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') closeLanguageMenu();
    });
  }

  let savedLanguage = 'no';
  try {
    savedLanguage = localStorage.getItem('melodyVoiceLanguage') || 'no';
  } catch (error) {
    // Default to Norwegian when browser storage is unavailable.
  }

  applyLanguage(savedLanguage);
}
