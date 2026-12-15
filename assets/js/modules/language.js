import { translations } from '../translations.js';

const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];

export function initLanguage() {
function applyLanguage(lang) {
    if (!Object.hasOwn(translations, lang)) lang = 'no';
    const t = translations[lang];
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
    // Apply explicit bindings outside the original section-specific selectors too.
    $('[data-i18n]').forEach(el => {
      const key=el.dataset.i18n;
      if(key!=='mapRoute' && typeof t[key]==='string') el.textContent=t[key];
    });
    $('[data-i18n-html]').forEach(el=>{
      const value=t[el.dataset.i18nHtml];
      if(typeof value==='string')el.innerHTML=value;
    });
    $('[data-i18n-placeholder]').forEach(el=>{
      const value=t[el.dataset.i18nPlaceholder];
      if(typeof value==='string')el.placeholder=value;
    });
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
    const privacy=$('.footer-privacy-link');
    if(privacy)privacy.textContent=({no:'Personvern',uk:'Конфіденційність',ru:'Конфиденциальность'})[lang];
    if(trigger)trigger.setAttribute('aria-label',({no:'Velg språk',uk:'Вибрати мову',ru:'Выбрать язык'})[lang]);
    const logo=$('.logo');if(logo)logo.setAttribute('aria-label',t.logoLabel);
    const description=document.querySelector('meta[name="description"]');
    if(description)description.content=({no:'Personlig sangundervisning i Oslo for barn, ungdom og voksne. Utvikle teknikk, musikalitet og ditt eget musikalske uttrykk med vokalpedagog Alona Krysan.',uk:'Індивідуальні уроки вокалу в Осло для дітей, підлітків і дорослих. Розвивайте техніку, музикальність та власне музичне вираження з викладачкою Алоною Крисан.',ru:'Индивидуальные уроки вокала в Осло для детей, подростков и взрослых. Развивайте технику, музыкальность и собственное музыкальное выражение с преподавателем Алоной Крысан.'})[lang];
    const footerLogo = $('.footer-logo'); if (footerLogo) footerLogo.setAttribute('aria-label', t.logoLabel);
    const mapFrame = $('.studio-map-frame iframe'); if (mapFrame) mapFrame.title = t.mapFrameTitle;
    const honeypotLabel = $('.form-honeypot label'); if (honeypotLabel && t.formHoneypot) honeypotLabel.firstChild.textContent = t.formHoneypot;
    $$('.visual img, .aboutvisual img').forEach((el,i) => el.alt = i === 0 ? t.imageAlt : t.teacherAlt);
    try { localStorage.setItem('melodyVoiceLanguage',lang); } catch(e) {}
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
}
