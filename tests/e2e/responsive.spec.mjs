import { test, expect } from '@playwright/test';
import fs from 'node:fs';

// Layout regression runs without real credentials, private records, or remote
// network. Existing page-specific functional tests continue to test live code
// against mocked Supabase responses.
const pages = fs.readdirSync('classroom').filter(name => name.endsWith('.html') && name !== 'lesson-native-prototype.html');
const sizes = [
  {width:320,height:568}, {width:390,height:844},
  {width:768,height:1024}, {width:1024,height:768},
  {width:1440,height:900}, {width:1920,height:1080},
  {width:844,height:390}
];
test.beforeEach(async ({page}) => {
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.hostname !== '127.0.0.1') return route.abort();
    if (route.request().resourceType() === 'script' &&
        !/responsive-navigation\.js|teacher-dashboard-layout\.js|student-sidebar\.js|messages-inbox-collapse\.js|language\.js/.test(url.pathname)) {
      return route.fulfill({contentType:'application/javascript',body:''});
    }
    return route.continue();
  });
  await page.emulateMedia({ reducedMotion:'reduce' });
});
for (const file of pages) {
  test(`responsive shell: ${file}`, async ({page}) => {
    await page.goto('/classroom/'+file);
    await expect(page.locator('link[href*="responsive.css"]')).toHaveCount(1);
    test.setTimeout(90000);
    for (const lang of ['no','uk','ru','en']) {
      await page.evaluate(lang => {localStorage.setItem('melodyVoiceLanguage',lang);window.dispatchEvent(new StorageEvent('storage',{key:'melodyVoiceLanguage',newValue:lang}));},lang);
      await expect(page.locator('html')).toHaveAttribute('lang',lang);
    for (const size of sizes) {
      await page.setViewportSize(size);
      for (const theme of ['light','dark']) {
        await page.locator('html').evaluate((element, theme) => {element.dataset.theme=theme},theme);
        const geometry = await page.evaluate(() => {
          const shell = document.querySelector('.app-shell');
          const sidebar = shell?.querySelector('.sidebar');
          const main = shell?.querySelector('.main-area');
          const r = main?.getBoundingClientRect();
          const v = document.documentElement.clientWidth;
          const clippedRevenue = [...document.querySelectorAll('.revenue-periods button,.revenue-kpi strong,.revenue-kpi-top>span:first-child')].filter(el => {
            const rect=el.getBoundingClientRect();
            return rect.width>0 && rect.height>0 && (el.scrollWidth>el.clientWidth+3 || el.scrollHeight>el.clientHeight+3);
          }).map(el=>el.textContent.trim());
          const overflowCandidates = document.documentElement.scrollWidth>v+2 ? [...document.querySelectorAll('body *')].filter(el=>{
            const rect=el.getBoundingClientRect(), css=getComputedStyle(el);
            return rect.width>0 && rect.right>v+2 && css.position!=='fixed' && !el.closest('.sidebar,.students-table-wrap,.teacher-table-wrap,.revenue-table-scroll,.studio-piano-keyboard');
          }).slice(0,12).map(el=>el.tagName+'.'+String(el.className?.baseVal??el.className).replace(/\s+/g,'.')) : [];
          return { overflowCandidates, clippedRevenue, viewport:v, mainRight:r?.right, mainWidth:r?.width,
            sidebarOverflow:sidebar && getComputedStyle(sidebar).overflowY,
            pageWidth:document.documentElement.scrollWidth };
        });
        if (geometry.mainRight !== undefined) {
          expect(geometry.mainRight, `${lang} ${size.width} ${theme} main boundary`).toBeLessThanOrEqual(geometry.viewport+2);
          expect(geometry.mainWidth).toBeGreaterThan(0);
          expect(geometry.sidebarOverflow).toBe('auto');
        }
        expect(geometry.clippedRevenue, `${lang} ${size.width} ${theme} revenue text`).toEqual([]);
        // Public/auth routes and dashboard outer shell must fit the viewport.
        // Instrument and data tables have intentionally local scrolling.
        expect(geometry.pageWidth, `${lang} ${size.width} ${theme} document width: ${geometry.overflowCandidates.join(", ")}`).toBeLessThanOrEqual(geometry.viewport+2);
      }
    }
    }
  });
}
for (const file of ['teacher-revenue.html','student-materials.html']) {
  test(`mobile drawer remains reachable: ${file}`, async ({page}) => {
    await page.setViewportSize({width:390,height:650});
    await page.goto('/classroom/'+file);
    const menu=page.locator('.mobile-menu'), sidebar=page.locator('.sidebar');
    const close=page.locator('.mv-mobile-backdrop');
    await expect(menu).toHaveAttribute('aria-expanded','false');
    expect(await sidebar.evaluate(el=>el.inert)).toBe(true);
    await menu.click();
    await expect(menu).toHaveAttribute('aria-expanded','true');
    await expect(sidebar).toHaveClass(/is-open/);
    expect(await sidebar.evaluate(el=>el.inert)).toBe(false);
    // Bottom navigation must remain reachable on a short mobile screen.
    const bottom=sidebar.locator('.sidebar-bottom .nav-link').last();
    await bottom.scrollIntoViewIfNeeded();
    await expect(bottom).toBeInViewport();
    await close.click({position:{x:385,y:300}});
    await expect(menu).toHaveAttribute('aria-expanded','false');
    await menu.click();
    await page.keyboard.press('Escape');
    await expect(menu).toHaveAttribute('aria-expanded','false');
    await page.setViewportSize({width:1024,height:768});
    await expect.poll(()=>sidebar.evaluate(el=>el.inert)).toBe(false);
  });
}

