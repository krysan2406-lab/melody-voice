import { test, expect } from '@playwright/test';
import fs from 'node:fs';

// Layout regression runs without real credentials, private records, or remote
// network. Existing page-specific functional tests continue to test live code
// against mocked Supabase responses.
const pages = fs.readdirSync('classroom').filter(name =>
  name.endsWith('.html') && !['lesson-native-prototype.html', 'reset-password.html'].includes(name)
);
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
      // Wait for WebKit's viewport, media-query and layout updates to settle
      // before measuring document geometry. Two frames avoid sampling the
      // intermediate width during rapid language/theme/viewport transitions.
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      // WebKit may dispatch MediaQueryList changes after setViewportSize resolves.
      // Check the persisted sidebar mode only on pages that actually render it.
      if (await page.locator('.student-app-shell').count()) {
        await expect.poll(() => page.evaluate(() => {
          const root = document.documentElement;
          const shell = document.querySelector('.student-app-shell');
          const desktop = root.clientWidth >= 721;
          const savedCompact = localStorage.getItem('melodyVoiceStudentSidebarCollapsedV1') === '1';
          return {
            expanded: root.classList.contains('student-sidebar-expanded') &&
              shell.classList.contains('sidebar-is-expanded'),
            compact: root.classList.contains('student-sidebar-compact') &&
              shell.classList.contains('sidebar-is-collapsed'),
            expectedExpanded: desktop && !savedCompact,
            expectedCompact: desktop && savedCompact
          };
        })).toEqual(size.width >= 721
          ? {expanded:true,compact:false,expectedExpanded:true,expectedCompact:false}
          : {expanded:false,compact:false,expectedExpanded:false,expectedCompact:false});
      }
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
          const overflowCandidates = [...document.querySelectorAll('html,body,body *')].filter(el=>{
            const rect=el.getBoundingClientRect(), css=getComputedStyle(el);
            const ownOverflow=el.scrollWidth>el.clientWidth+3 && !['auto','scroll','clip','hidden'].includes(css.overflowX);
            return rect.width>0 && (rect.right>v+2 || ownOverflow) &&
              !el.closest('.sidebar,.students-table-wrap,.teacher-table-wrap,.revenue-table-scroll,.payment-log-table-wrap,.studio-piano-keyboard');
          }).slice(0,16).map(el=>{
            const rect=el.getBoundingClientRect(), css=getComputedStyle(el);
            return {tag:el.tagName,className:String(el.className?.baseVal??el.className),
              id:el.id,rect:{x:Math.round(rect.x*10)/10,right:Math.round(rect.right*10)/10,width:Math.round(rect.width*10)/10},
              clientWidth:el.clientWidth,scrollWidth:el.scrollWidth,overflowX:css.overflowX,position:css.position,minWidth:css.minWidth};
          });
          const pseudoOverflow=['html','body'].flatMap(selector=>['::before','::after'].map(pseudo=>{
            const css=getComputedStyle(document.querySelector(selector),pseudo);
            return {selector,pseudo,content:css.content,position:css.position,width:css.width,left:css.left,right:css.right,transform:css.transform};
          })).filter(item=>item.content!=='none' && item.content!=='normal');
          const metrics = ['html','body','.app-shell','.teacher-app-shell','.main-area','.topbar','.topbar-actions','.mobile-menu','.sidebar','.revenue-page-content','.payment-log-page'].map(selector => {
            const el=document.querySelector(selector); if(!el) return {selector,missing:true};
            const rect=el.getBoundingClientRect(), css=getComputedStyle(el);
            return {selector,rect:{x:Math.round(rect.x*10)/10,right:Math.round(rect.right*10)/10,width:Math.round(rect.width*10)/10},
              clientWidth:el.clientWidth,scrollWidth:el.scrollWidth,offsetWidth:el.offsetWidth,
              position:css.position,display:css.display,transform:css.transform,overflowX:css.overflowX,minWidth:css.minWidth,width:css.width};
          });
          const positioned = [...document.querySelectorAll('body *')].map(el => {
            const css=getComputedStyle(el), rect=el.getBoundingClientRect();
            return {el,css,rect};
          }).filter(x => ['fixed','absolute'].includes(x.css.position));
          const positionedDiagnostics = positioned.map(({el,css,rect}) => ({
            tag:el.tagName,id:el.id,className:String(el.className?.baseVal??el.className),
            position:css.position,display:css.display,visibility:css.visibility,opacity:css.opacity,
            rect:{x:Math.round(rect.x*10)/10,left:Math.round(rect.left*10)/10,right:Math.round(rect.right*10)/10,width:Math.round(rect.width*10)/10},
            width:css.width,minWidth:css.minWidth,maxWidth:css.maxWidth,left:css.left,right:css.right,
            transform:css.transform,overflowX:css.overflowX,zIndex:css.zIndex,
            scrollWidth:el.scrollWidth,clientWidth:el.clientWidth
          })).filter(x => x.rect.right>v+2 || x.rect.left < -2 || x.scrollWidth>x.clientWidth+3).slice(0,80);
          const isolation = [];
          for (const {el,css,rect} of positioned) {
            if (css.display==='none' || rect.width===0 || rect.height===0) continue;
            const before=document.documentElement.scrollWidth;
            const old=el.style.getPropertyValue('display'), priority=el.style.getPropertyPriority('display');
            el.style.setProperty('display','none','important');
            const after=document.documentElement.scrollWidth;
            if (after < before) isolation.push({tag:el.tagName,id:el.id,className:String(el.className?.baseVal??el.className),before,after,
              rect:{left:rect.left,right:rect.right,width:rect.width},position:css.position});
            if (old) el.style.setProperty('display',old,priority); else el.style.removeProperty('display');
          }
          return { overflowCandidates, pseudoOverflow, positionedDiagnostics, isolation, clippedRevenue, metrics, viewport:v, mainRight:r?.right, mainWidth:r?.width,
            sidebarOverflow:sidebar && getComputedStyle(sidebar).overflowY,
            pageWidth:document.documentElement.scrollWidth,htmlClientWidth:document.documentElement.clientWidth,bodyWidth:document.body.scrollWidth };
        });
        if (geometry.mainRight !== undefined) {
          expect(geometry.mainRight, `${lang} ${size.width} ${theme} main boundary`).toBeLessThanOrEqual(geometry.viewport+2);
          expect(geometry.mainWidth).toBeGreaterThan(0);
          expect(geometry.sidebarOverflow).toBe('auto');
        }
        expect(geometry.clippedRevenue, `${lang} ${size.width} ${theme} revenue text`).toEqual([]);
        // Public/auth routes and dashboard outer shell must fit the viewport.
        // Instrument and data tables have intentionally local scrolling.
        expect(geometry.pageWidth, `${lang} ${size.width} ${theme} document width: ${JSON.stringify({overflowCandidates:geometry.overflowCandidates,pseudoOverflow:geometry.pseudoOverflow,bodyWidth:geometry.bodyWidth})}`).toBeLessThanOrEqual(geometry.viewport+2);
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

