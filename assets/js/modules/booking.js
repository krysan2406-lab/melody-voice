import { translations } from '../translations.js';

const $ = (selector) => document.querySelector(selector);

export function initBooking() {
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
        trigger.removeAttribute('aria-invalid');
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
    nativeSelect.addEventListener('change', () => {
      syncSelection();
      trigger.removeAttribute('aria-invalid');
    });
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
        if (experience) {
          experience.selectedIndex = 0;
          experience.dispatchEvent(new Event('change', { bubbles: true }));
        }
        $('#experienceSelect .elegant-select-trigger')?.removeAttribute('aria-invalid');
        status.textContent = t.formSuccess;
      } catch (error) {
        status.replaceChildren(document.createTextNode(t.formError + ' '));
        const values = [...new FormData(bookingForm).entries()]
          .filter(([key, value]) => key !== '_gotcha' && key !== 'form-name' && String(value).trim())
          .map(([key, value]) => `${key}: ${value}`);
        const subject = 'Ny forespørsel om prøvetime – Melody Voice';
        const body = values.join('\\n');
        const mailto = new URL('mailto:melodyvoice.no@mail.com');
        mailto.searchParams.set('subject', subject);
        mailto.searchParams.set('body', body);
        const fallback = document.createElement('a');
        fallback.href = mailto.toString();
        fallback.textContent = ({no:'Send forespørselen på e-post',uk:'Надіслати запит електронною поштою',ru:'Отправить запрос по электронной почте'})[lang] || 'Send forespørselen på e-post';
        status.append(fallback);
      } finally {
        submit.disabled = false;
      }
    });
  }
}
