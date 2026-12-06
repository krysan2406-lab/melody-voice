import fs from 'node:fs';
import path from 'node:path';
import { translations } from '../assets/js/translations.js';

const errors = [];
const htmlFiles = ['index.html', 'personvern.html'];
const exists = (file) => fs.existsSync(file);

for (const file of htmlFiles) {
  const source = fs.readFileSync(file, 'utf8');
  const ids = [...source.matchAll(/\bid=["']([^"']+)["']/g)].map((m) => m[1]);
  const duplicates = ids.filter((id, index) => ids.indexOf(id) !== index);
  if (duplicates.length) errors.push(file + ': duplicate IDs: ' + [...new Set(duplicates)].join(', '));

  for (const [, href] of source.matchAll(/\bhref=["']([^"']+)["']/g)) {
    if (href.startsWith('#') && !ids.includes(href.slice(1))) {
      errors.push(file + ': missing in-page target ' + href);
    } else if (href.startsWith('/') && !href.startsWith('//')) {
      const localPath = href.split(/[?#]/)[0];
      if (localPath && localPath !== '/' && !exists(path.join('.', localPath.slice(1)))) {
        errors.push(file + ': local href target does not exist: ' + href);
      }
    }
  }

  for (const [, src] of source.matchAll(/\bsrc=["']([^"']+)["']/g)) {
    if (src.startsWith('/') && !src.startsWith('//')) {
      const localPath = src.split(/[?#]/)[0];
      if (!exists(path.join('.', localPath.slice(1)))) errors.push(file + ': local src target does not exist: ' + src);
    }
  }

  for (const [, attrs] of source.matchAll(/<img\b([^>]*)>/gi)) {
    if (!/\balt=["']/.test(attrs)) errors.push(file + ': image without alt attribute');
  }
}

const index = fs.readFileSync('index.html', 'utf8');
const translationKeys = new Set(Object.keys(translations.no));
for (const lang of ['uk', 'ru']) {
  const keys = Object.keys(translations[lang] || {});
  const missing = [...translationKeys].filter((key) => !keys.includes(key));
  const extra = keys.filter((key) => !translationKeys.has(key) && key !== 'eyebrow');
  if (missing.length || extra.length) {
    errors.push('translations.' + lang + ': missing [' + missing.join(', ') + '], extra [' + extra.join(', ') + ']');
  }
}
for (const [, key] of index.matchAll(/\bdata-i18n(?:-html|-placeholder|-aria-label|-title|-alt)?=["']([^"']+)["']/g)) {
  if (!translationKeys.has(key)) errors.push('index.html: translation key not found: ' + key);
}

const languageModule = fs.readFileSync('assets/js/modules/language.js', 'utf8');
if (!languageModule.includes("$('[data-i18n]')") || languageModule.includes("footer .foot > div > small")) {
  errors.push('language module: generic translation pass or safe footer handling check failed');
}

const form = index.match(/<form\b[\s\S]*?<\/form>/i)?.[0];
if (!form) {
  errors.push('index.html: booking form not found');
} else {
  const formIds = new Set([...form.matchAll(/\bid=["']([^"']+)["']/g)].map((m) => m[1]));
  const labelsFor = new Set([...form.matchAll(/<label\b[^>]*\bfor=["']([^"']+)["']/gi)].map((m) => m[1]));
  const wrappedLabelControls = new Set();
  const wrappedLabelNames = new Set();
  for (const [, body] of form.matchAll(/<label\b[^>]*>([\s\S]*?)<\/label>/gi)) {
    for (const [, id] of body.matchAll(/\bid=["']([^"']+)["']/g)) wrappedLabelControls.add(id);
    for (const [, name] of body.matchAll(/\bname=["']([^"']+)["']/g)) wrappedLabelNames.add(name);
  }
  for (const [, tagName, attrs] of form.matchAll(/<(input|select|textarea)\b([^>]*)>/gi)) {
    if (/\btype=["']hidden["']/.test(attrs) || /\bname=["']_gotcha["']/.test(attrs) || /\baria-hidden=["']true["']/.test(attrs)) continue;
    const id = attrs.match(/\bid=["']([^"']+)["']/)?.[1];
    const name = attrs.match(/\bname=["']([^"']+)["']/)?.[1];
    if ((!id || (!labelsFor.has(id) && !wrappedLabelControls.has(id))) && (!name || !wrappedLabelNames.has(name))) {
      errors.push('booking form: control ' + (id || name || '(without id or name)') + ' has no associated label');
    }
  }
  for (const labelId of labelsFor) {
    if (!formIds.has(labelId)) errors.push('booking form: label points to missing control #' + labelId);
  }
}

const cssEntry = fs.readFileSync('assets/css/site.css', 'utf8');
for (const [, relative] of cssEntry.matchAll(/@import\s+url\(["'](.+?)["']\)/g)) {
  if (!exists(path.join('assets/css', relative))) errors.push('CSS import not found: ' + relative);
}

if (errors.length) {
  console.error(errors.map((error) => '✗ ' + error).join('\n'));
  process.exit(1);
}
console.log('✓ HTML IDs and local links');
console.log('✓ Image alt attributes');
console.log('✓ Booking form label associations');
console.log('✓ Translation keys across NO / UK / RU');
console.log('✓ CSS imports');
