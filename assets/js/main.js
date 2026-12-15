import { initLanguage } from './modules/language.js?v=20261215-i18n1';
import { initBooking } from './modules/booking.js';
import { initVisualEffects, initAboutToggle } from './modules/interactions.js';

initVisualEffects();
initLanguage();
initBooking();
initAboutToggle();
