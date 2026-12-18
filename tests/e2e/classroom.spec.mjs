import { test, expect } from '@playwright/test';

// Local UI regression tests. No real auth, email, Storage, or database requests.
const fakeClient = `
export function createClient() {
  return {
    auth: {
      getSession: async () => ({ data: { session: null }, error: null }),
      getUser: async () => ({ data: { user: null }, error: null }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
      signInWithPassword: async () => ({ data: {}, error: { message: 'Test invalid credentials' } }),
      signOut: async () => ({ error: null })
    }
  };
}
`;

test.beforeEach(async ({ page }) => {
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.origin === 'http://127.0.0.1:8765') return route.continue();
    if (url.hostname === 'cdn.jsdelivr.net' && url.pathname.includes('/@supabase/supabase-js@')) {
      return route.fulfill({ status: 200, contentType: 'application/javascript', headers: { 'Access-Control-Allow-Origin': '*' }, body: fakeClient });
    }
    return route.abort();
  });
  await page.emulateMedia({ reducedMotion: 'reduce' });
});

test('landing renders and both role entry points exist', async ({ page }) => {
  await page.goto('/classroom/index.html');
  await expect(page.locator('#hero-title')).toBeVisible();
  await expect(page.locator('a.login-button')).toHaveAttribute('href', './login.html');
  await expect(page.locator('a[href="./student-login.html"]').first()).toBeAttached();
  await expect(page.locator('a[href="./account.html"]').first()).toBeAttached();
});

test('theme changes and survives reload', async ({ page }) => {
  await page.goto('/classroom/index.html');
  const toggle = page.locator('#publicThemeToggle');
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  await toggle.click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.reload();
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await toggle.click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
});

test('demo tabs show exactly one panel', async ({ page }) => {
  await page.goto('/classroom/index.html');
  for (const index of [1, 2, 3, 0]) {
    await page.locator('[data-demo="' + index + '"]').click();
    await expect(page.locator('[data-demo="' + index + '"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('[data-demo-panel="' + index + '"]')).toBeVisible();
    await expect(page.locator('[data-demo-panel]:not([hidden])')).toHaveCount(1);
  }
});

test('teacher login and registration modes switch', async ({ page }) => {
  await page.goto('/classroom/account.html');
  await expect(page.locator('#accountForm')).toBeVisible();
  await page.locator('#showLogin').click();
  await expect(page.locator('#showLogin')).toHaveAttribute('aria-pressed', 'true');
  await page.locator('#showSignup').click();
  await expect(page.locator('#showSignup')).toHaveAttribute('aria-pressed', 'true');
});

test('student login has required email and password', async ({ page }) => {
  await page.goto('/classroom/student-login.html');
  await expect(page.locator('#studentEmail')).toHaveAttribute('type', 'email');
  await expect(page.locator('#studentPassword')).toHaveAttribute('type', 'password');
  await expect(page.locator('#studentLoginSubmit')).toBeEnabled();
  expect(await page.locator('#studentLoginForm').evaluate(form => form.checkValidity())).toBe(false);
});

test('teacher dashboard redirects when session is missing (mock auth)', async ({ page }) => {
  await page.goto('/classroom/teacher-dashboard.html');
  await expect(page).toHaveURL(/\/classroom\/account\.html/);
});

test('student calendar redirects when session is missing (mock auth)', async ({ page }) => {
  await page.goto('/classroom/student-calendar.html');
  await expect(page).toHaveURL(/\/classroom\/student-login\.html/);
});


test('student dashboard compact calendar shows selected lessons without leaving month or week', async ({ page }) => {
  await page.route('**/student-auth-context.js*', route => route.fulfill({
    contentType: 'application/javascript',
    body: `export async function getStudentContext() { return { student: { id: 'student-test' }, studentId: 'student-test', studioId: 'studio-test', userId: 'user-test', name: 'Test Student', studioName: 'Test Studio', timezone: 'Europe/Oslo' }; }
      export async function initializeStudentPage() {}`
  }));
  await page.route('**/classroom-materials-common.js*', route => route.fulfill({
    contentType: 'application/javascript',
    body: `export const materialIcon=()=>''; export const materialTypeLabel=()=> 'PDF'; export async function downloadMaterialFile() { window.__materialDownloads=(window.__materialDownloads||0)+1; }`
  }));
  await page.route('**/core/supabase-client.js*', route => route.fulfill({
    contentType: 'application/javascript',
    body: `const lesson = { id: 'lesson-test', student_profile_id: 'student-test', subject: 'voice', starts_at: new Date().toISOString(), duration_minutes: 30, delivery_mode: 'online', topic: 'Test lesson', status: 'scheduled' };
      const metricState = { lessonStatus: 'scheduled', materials: 2, messages: 8 };
      window.__studentMetricTest = metricState;
      const readIds = ['read-material'];
      const shared = {uploader_role:'teacher',is_published:true,resource_type:'document',file_name:'lesson.pdf',storage_path:'test/lesson.pdf'};
      const materialRows = [{...shared,id:'new-material',title:'New teacher PDF'},{...shared,id:'read-material',title:'Already opened PDF'},{...shared,id:'own-material',title:'Own upload',uploader_role:'student'},{...shared,id:'draft-material',title:'Unpublished draft',is_published:false}];
      export const supabase = { from(table) {
        const rows = table === 'lessons' ? [{...lesson, status: metricState.lessonStatus}] : table === 'classroom_materials' ? Array(metricState.materials).fill({}) : table === 'classroom_messages' ? Array(metricState.messages).fill({}) : [];
        let selected = ''; const q = { select(cols){selected=cols;return q}, insert(row){if(table==='student_material_reads') readIds.push(row.material_id);return Promise.resolve({error:null})}, eq(){return q}, neq(){return q}, is(){return q}, order(){return q}, limit(){return q}, range(){return Promise.resolve({data:table==='student_material_reads'?readIds.map(material_id=>({material_id})):table==='classroom_materials'&&selected.includes('uploader_role')?materialRows:rows,error:null})}, maybeSingle(){return Promise.resolve({data:null,error:null})}, then(resolve,reject){return Promise.resolve({data:rows,count:rows.length,error:null}).then(resolve,reject)} };
        return q;
      }, channel(){const channel = { on(){return channel}, subscribe(){return channel} }; return channel;}, removeChannel(){} };`
  }));
  await page.goto('/classroom/dashboard.html');
  const overview = page.locator('#studentCalendarGrid');
  const selection = page.locator('#studentCalendarSelection');
  await expect(selection).toBeVisible();
  await expect(page.locator('#studentRegisteredLessonCount')).toHaveText('1');
  await expect(page.locator('#studentCompletedLessonCount')).toHaveText('0');
  await expect(page.locator('#studentMaterialCount')).toHaveText('2');
  await expect(page.locator('#studentTotalMessageCount')).toHaveText('8');
  const newMaterials = page.locator('#studentNewMaterials');
  await expect(newMaterials.locator('.student-new-material-row')).toHaveCount(1);
  await expect(newMaterials).toContainText('New teacher PDF');
  await expect(newMaterials).not.toContainText('Already opened PDF');
  await expect(newMaterials).not.toContainText('Own upload');
  await expect(newMaterials).not.toContainText('Unpublished draft');
  await newMaterials.locator('[data-material-file="new-material"]').click();
  await expect(newMaterials).toContainText('Ingen nye materialer');
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(newMaterials.locator('.student-new-material-row')).toHaveCount(0);
  expect(await page.evaluate(() => window.__materialDownloads)).toBe(1);
  await expect(overview.locator('.student-overview-calendar-day.is-today')).toHaveAttribute('aria-pressed', 'true');
  await expect(selection.locator('[data-student-event="lesson-test"]')).toBeVisible();
  await expect(page.locator('#studentCalendarCount')).toHaveText('1 TIME');
  await overview.locator('.student-overview-calendar-day:not(.is-today):not(.is-outside)').first().click();
  await expect(page.locator('[data-student-view="month"]')).toHaveAttribute('aria-pressed','true');
  await expect(page.locator('#studentCalendarCount')).toHaveText('0 TIMER');
  await expect(page.locator('#studentCalendarToday')).toHaveCount(0);
  await expect(page.locator('[data-student-view="day"]')).toHaveCount(0);
  await overview.locator('.student-overview-calendar-day.is-today').click();
  await selection.locator('[data-student-event="lesson-test"]').click();
  await expect(page.locator('#studentLessonDialog')).toBeVisible();
  await expect(page.locator('#studentLessonTitle')).toHaveText('Test lesson');
  await page.locator('.student-lesson-close').click();
  await page.locator('[data-student-view="week"]').click();
  await expect(overview.locator('.student-overview-calendar-day')).toHaveCount(7);
  await expect(selection.locator('[data-student-event="lesson-test"]')).toBeVisible();
  await page.locator('[data-student-view="month"]').click();
  await expect(page.locator('[data-student-view="month"]')).toHaveAttribute('aria-pressed','true');
  await page.evaluate(() => {
    Object.assign(window.__studentMetricTest, {lessonStatus: 'completed', materials: 3, messages: 9});
    window.dispatchEvent(new Event('focus'));
  });
  await expect(page.locator('#studentRegisteredLessonCount')).toHaveText('1');
  await expect(page.locator('#studentCompletedLessonCount')).toHaveText('1');
  await expect(page.locator('#studentMaterialCount')).toHaveText('3');
  await expect(page.locator('#studentTotalMessageCount')).toHaveText('9');
  // Student navigation uses the teacher timing, stable row positions, and persistent desktop state.
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const sidebar = page.locator('.student-app-shell .sidebar');
  const toggle = sidebar.locator('[data-sidebar-toggle]');
  const row = sidebar.locator('.side-nav .nav-link').first();
  const label = row.locator('span').first();
  await expect(sidebar.locator('.brand-caption')).toHaveCount(0);
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect(sidebar).toHaveCSS('width', '244px');
  await expect(sidebar).toHaveCSS('transition-duration', '0.54s, 0.54s');
  const rowY = (await row.boundingBox()).y;
  const toggleY = (await toggle.boundingBox()).y;
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(sidebar).toHaveCSS('width', '78px');
  await expect(label).toHaveCSS('visibility', 'hidden');
  expect((await row.boundingBox()).y).toBeCloseTo(rowY, 0);
  expect((await toggle.boundingBox()).y).toBeCloseTo(toggleY, 0);
  await expect(toggle.locator('path')).toHaveAttribute('d', 'm9 5 7 7-7 7');
  await page.reload();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(sidebar).toHaveCSS('width', '78px');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect(sidebar).toHaveCSS('width', '244px');
  await expect(label).toHaveCSS('opacity', '1');
  await expect(toggle.locator('path')).toHaveAttribute('d', 'm15 5-7 7 7 7');
  const icons = sidebar.locator('.student-nav-icon');
  await expect(icons).toHaveCount(8);
  await expect.poll(() => icons.evaluateAll(nodes => nodes.every(icon => icon.getBBox().width > 0))).toBe(true);
  const geometry = await icons.evaluateAll(nodes => nodes.map(icon => {
    const box = icon.getBBox();
    return [box.x, box.y, box.width, box.height];
  }));
  await expect(sidebar.locator('a[href="./dashboard.html#practice"]')).toHaveCount(0);
  await page.evaluate(() => { location.hash = 'practice'; });
  await expect(sidebar.locator('.nav-link.is-active')).toHaveCount(1);
  await expect(sidebar.locator('a[href="#overview"]')).toHaveAttribute('aria-current','page');
  expect(await icons.evaluateAll(nodes => nodes.map(icon => {
    const box = icon.getBBox();
    return [box.x, box.y, box.width, box.height];
  }))).toEqual(geometry);
  await sidebar.locator('a[href="#overview"]').click();
  await expect(sidebar.locator('.nav-link.is-active')).toHaveCount(1);
  await expect(sidebar.locator('a[href="#overview"]')).toHaveAttribute('aria-current','page');
  // The greeting changes at the same Oslo-local times as the teacher dashboard.
  const greeting = page.locator('#studentGreeting');
  await expect(page.locator('.welcome-row .eyebrow')).toHaveCount(0);
  for (const [time, expected] of [
    ['2026-12-16T03:59:00Z','God natt, Test'],
    ['2026-12-16T04:00:00Z','God morgen, Test'],
    ['2026-12-16T10:00:00Z','God dag, Test'],
    ['2026-12-16T16:00:00Z','God kveld, Test'],
    ['2026-12-16T21:00:00Z','God natt, Test']
  ]) {
    await page.clock.setFixedTime(new Date(time));
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await expect(greeting).toHaveText(expected);
  }
  await page.locator('.language-trigger').click();
  await page.locator('.language-menu [data-lang="uk"]').click();
  await expect(greeting).toHaveText('Доброї ночі, Test');
  await page.locator('.language-trigger').click();
  await page.locator('.language-menu [data-lang="ru"]').click();
  await expect(greeting).toHaveText('Доброй ночи, Test');
});


test('student odometer spins every digit, preserves exact values and skips unchanged counts', async ({ page }) => {
  await page.goto('/classroom/index.html');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const result = await page.evaluate(async () => {
    const { renderSharedOdometer } = await import('/classroom/assets/js/shared-odometer.js?v=20261216-student1');
    const node = document.createElement('strong');
    node.id = 'student-odometer-test';
    node.style.fontSize = '38px';
    document.body.append(node);
    renderSharedOdometer(node, 0, { fullCycle: true });
    const zeroSpins = node.getAnimations({subtree:true}).length > 0;
    renderSharedOdometer(node, 10, { fullCycle: true });
    const animations = node.getAnimations({subtree:true});
    renderSharedOdometer(node, 10, { fullCycle: true });
    const sameAnimation = animations[0] === node.getAnimations({subtree:true})[0];
    return { zeroSpins, sameAnimation, label: node.getAttribute('aria-label') };
  });
  expect(result).toEqual({zeroSpins:true, sameAnimation:true, label:'10'});
  await expect(page.locator('#student-odometer-test')).toHaveText('10');
  await page.emulateMedia({ reducedMotion:'reduce' });
  await page.evaluate(async () => {
    const { renderSharedOdometer } = await import('/classroom/assets/js/shared-odometer.js?v=20261216-student1');
    renderSharedOdometer(document.getElementById('student-odometer-test'), 2, {fullCycle:true});
  });
  await expect(page.locator('#student-odometer-test')).toHaveText('2');
});

test('student settings use real-profile semantics and persist theme, language and email preferences', async ({ page }) => {
  await page.route('**/core/supabase-client.js*', route => route.fulfill({
    contentType: 'application/javascript',
    body: `const user = { id: 'student-user', email: 'student@example.test' };
      const rows = { studio_members: {id:'membership',studio_id:'studio-test',role:'student',status:'active'}, profiles:{display_name:'Test Student',locale:'no'}, student_profiles:{id:'student-test',studio_id:'studio-test',studio_member_id:'membership',preferred_name:'Test Student',email:user.email}, studios:{id:'studio-test',name:'Test Studio',timezone:'Europe/Oslo'} };
      export const supabase = {
        auth:{getSession:async()=>({data:{session:{user}},error:null}),getUser:async()=>({data:{user},error:null}),onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})},
        from(table){
          const q={select(){return q},eq(){return q},neq(){return q},is(){return q},order(){return q},limit(){return q},maybeSingle(){return Promise.resolve({data:table==='notification_preferences'?{email_messages_enabled:localStorage.getItem('mockEmailPreference')!=='false'}:rows[table]||null,error:null})},upsert(values){if(values.user_id!==user.id)return Promise.resolve({error:{message:'Wrong user'}});if('email_messages_enabled' in values)localStorage.setItem('mockEmailPreference',String(values.email_messages_enabled));if('lesson_reminder_locale' in values)localStorage.setItem('mockReminderLocale',values.lesson_reminder_locale);return Promise.resolve({error:null})},then(resolve,reject){return Promise.resolve({data:[],count:0,error:null}).then(resolve,reject)}};
          return q;
        },channel(){const c={on(){return c},subscribe(){return c}};return c},removeChannel(){}
      };`
  }));
  await page.setViewportSize({width:1280,height:900});
  await page.goto('/classroom/settings.html');
  await page.waitForFunction(() => document.body.dataset.studentAuthReady === 'true' || document.body.dataset.studentAuthError === 'true');
  expect(await page.locator('body').getAttribute('data-student-auth-error')).not.toBe('true');
  await expect(page.locator('body')).toHaveAttribute('data-student-email', 'student@example.test');
  await expect(page.locator('#main-content')).toBeVisible();
  await expect(page.locator('#studentAccountDisplayName')).toHaveText('Test Student');
  await expect(page.locator('#studentAccountEmail')).toHaveText('student@example.test');
  await expect(page.locator('#studentAccountStatus')).toHaveText('AKTIV KONTO');
  await expect(page.locator('.settings-card-icon svg')).toHaveCount(4);
  await expect(page.locator('.preview-pill')).toHaveCount(0);

  const notifications = page.locator('#studentEmailMessagesEnabled');
  await expect(notifications).toBeEnabled();
  await expect(notifications).toBeChecked();
  await notifications.check({ force: true });
  await notifications.uncheck({ force: true });
  await expect(notifications).not.toBeChecked();
  await expect(notifications).toBeEnabled();
  await expect.poll(() => page.evaluate(() => localStorage.getItem('mockEmailPreference'))).toBe('false');

  const trigger = name => page.locator('#'+name+' + .mv-select-trigger');
  await trigger('studentThemeSetting').click();
  await page.getByRole('option',{name:'Mørkt tema'}).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme','dark');
  await expect(page.locator('#studentThemeSetting')).toHaveValue('dark');

  await trigger('studentLanguageSetting').click();
  await page.getByRole('option',{name:'Українська'}).click();
  await expect(page.locator('html')).toHaveAttribute('lang','uk');
  await expect(page.locator('#studentLanguageSetting')).toHaveValue('uk');
  await expect(page.locator('#appearance h2')).toHaveText('Вигляд і мова');
  await expect.poll(() => page.evaluate(() => localStorage.getItem('mockReminderLocale'))).toBe('uk');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme','dark');
  await expect(page.locator('html')).toHaveAttribute('lang','uk');
  await expect(notifications).not.toBeChecked();
  await expect(notifications).toBeEnabled();

  page.once('dialog', dialog => dialog.accept());
  await page.locator('#resetStudentSettings').click();
  await expect(page.locator('html')).toHaveAttribute('data-theme','light');
  await expect(page.locator('html')).toHaveAttribute('lang','no');
  await expect(notifications).not.toBeChecked();
  const download = page.waitForEvent('download');
  await page.locator('#exportStudentSettings').click();
  expect((await download).suggestedFilename()).toBe('melody-voice-student-settings.json');
  // Topbar and the settings select always represent the same persisted theme.
  const quickTheme = page.locator('[data-student-theme-toggle]');
  await expect(quickTheme).toHaveAttribute('aria-pressed','false');
  await quickTheme.click();
  await expect(page.locator('html')).toHaveAttribute('data-theme','dark');
  await expect(quickTheme).toHaveAttribute('aria-pressed','true');
  await expect(page.locator('#studentThemeSetting')).toHaveValue('dark');
  await page.reload();
  await expect(quickTheme).toHaveAttribute('aria-pressed','true');
  await expect(page.locator('#studentThemeSetting')).toHaveValue('dark');
  await trigger('studentThemeSetting').click();
  await page.getByRole('option',{name:'Lyst tema'}).click();
  await expect(quickTheme).toHaveAttribute('aria-pressed','false');
  await expect(page.locator('html')).toHaveAttribute('data-theme','light');
});

test('every student page references the same shared navigation icon set', async ({ request }) => {
  const pages = ['dashboard','student-calendar','student-lesson-room','student-materials','student-messages','settings','help-support'];
  const expected = ['overview','calendar','lesson','materials','messages','settings','help','logout'];
  for (const page of pages) {
    const response = await request.get('/classroom/' + page + '.html');
    expect(response.ok()).toBeTruthy();
    const html = await response.text();
    const actual = [...html.matchAll(/<use href="\.\/assets\/icons\/student-navigation\.svg\?v=[^"#]+#([^"]+)"/g)].map(match => match[1]);
    expect(actual, page + ' icons').toEqual(expected);
    expect((html.match(/data-student-theme-toggle/g)||[]).length, page + ' theme toggle').toBe(1);
  }
  const sprite = await request.get('/classroom/assets/icons/student-navigation.svg');
  expect(sprite.ok()).toBeTruthy();
  const body = await sprite.text();
  expect([...body.matchAll(/<symbol id="([^"]+)"/g)].map(match => match[1])).toEqual(expected);
});

test('student lesson history is collapsed, filterable and keeps real unread state across refreshes', async ({ page }) => {
  await page.route('**/student-auth-context.js*', route => route.fulfill({
    contentType:'application/javascript',
    body:`export async function getStudentContext(){return {student:{id:'student-test'},studentId:'student-test',studioId:'studio-test',userId:'user-test',name:'Test Student',timezone:'Europe/Oslo'};} export async function initializeStudentPage(){}`
  }));
  await page.route('**/core/supabase-client.js*', route => route.fulfill({
    contentType:'application/javascript',
    body:`const rows = Array.from({length:12},(_,i)=>({id:'notice-'+i,lesson_id:'lesson-test',notification_type:i%2?'lesson_cancelled':'lesson_rescheduled',subject:'voice',previous_starts_at:'2026-12-18T09:00:00Z',new_starts_at:i%2?null:'2026-12-19T09:00:00Z',created_at:new Date(Date.UTC(2026,11,16-i,8)).toISOString(),read_at:i%3===0?'2026-12-16T09:00:00Z':null}));
      export const supabase = {from(table) {
        let values, ids;
        const q = { select(){return q},eq(){return q},neq(){return q},is(){return q},order(){return q},limit(){return q},
          in(key,items){ids=items;return q},
          update(next){values=next;return q},
          range(start,end){return Promise.resolve({data:table==='student_notifications'?rows.slice(start,end+1).map(row=>({...row})):[],error:null})},
          maybeSingle(){return Promise.resolve({data:null,error:null})},
          then(resolve,reject){
            if(table==='student_notifications'&&values)for(const row of rows)if(ids.includes(row.id)&&!row.read_at)row.read_at=values.read_at;
            return Promise.resolve({data:[],count:0,error:null}).then(resolve,reject);
          }
        }; return q;},channel(){const c={on(){return c},subscribe(){return c}};return c},removeChannel(){} };`
  }));
  await page.goto('/classroom/dashboard.html');
  const panel = page.locator('#studentLessonNotifications');
  const toggle = page.locator('#studentHistoryToggle');
  const body = page.locator('#studentHistoryBody');
  const rows = panel.locator('.student-notification-card');
  const count = page.locator('#studentLessonNotificationCount');
  await expect(panel).toBeVisible();
  await expect(count).toHaveText('8');
  await expect(toggle).toHaveAttribute('aria-expanded','false');
  await expect(body).toHaveAttribute('inert','');
  await expect(body).toHaveCSS('height','0px');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded','true');
  await expect(body).not.toHaveAttribute('inert','');
  await expect(rows).toHaveCount(10);
  await page.locator('#studentHistoryMore').click();
  await expect(rows).toHaveCount(12);
  await page.locator('#studentHistoryType').selectOption('lesson_cancelled');
  await expect(rows).toHaveCount(6);
  await expect(panel.locator('.student-notification-card.is-rescheduled')).toHaveCount(0);
  await expect(panel.locator('.is-cancelled .student-notification-icon svg')).toHaveCount(6);
  await page.locator('#studentHistoryRead').selectOption('unread');
  await expect(rows).toHaveCount(4);
  await rows.first().locator('[data-mark-student-notification-read]').click();
  await expect(count).toHaveText('7');
  await expect(rows).toHaveCount(3);
  await toggle.click();
  await expect(body).toHaveAttribute('inert','');
  await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
  await expect(toggle).toHaveAttribute('aria-expanded','false');
  await toggle.click();
  await expect(page.locator('#studentHistoryType')).toHaveValue('lesson_cancelled');
  await expect(page.locator('#studentHistoryRead')).toHaveValue('unread');
  await page.locator('#studentNotificationsMarkAllRead').click();
  await expect(count).toHaveText('0');
  await expect(rows).toHaveCount(0);
  await expect(panel.locator('.student-history-empty')).toBeVisible();
  await page.locator('#studentHistoryType').selectOption('lesson_rescheduled');
  await page.locator('#studentHistoryRead').selectOption('read');
  await expect(rows).toHaveCount(6);
  await expect(panel.locator('.is-rescheduled .student-notification-icon svg')).toHaveCount(6);
});

test('student library unifies teacher and own files, filters, sorts and uploads', async ({ page }) => {
  await page.route('**/student-auth-context.js*', route=>route.fulfill({contentType:'application/javascript', body:`export async function getStudentContext(){return {studentId:'student-test',studioId:'studio-test',userId:'user-test',name:'Test Student'}} export async function initializeStudentPage(){}`}));
  await page.route('**/classroom-materials-common.js*', route=>route.fulfill({contentType:'application/javascript',body:`export function createMaterialId(){return 'uploaded-file'} export function makeMaterialStoragePath(){return 'test/new.pdf'} export function inspectMaterialFile(){return {resourceType:'document',mimeType:'application/pdf'}} export async function uploadMaterialFile(){} export async function downloadMaterialFile(){window.__pdfDownloads=(window.__pdfDownloads||0)+1;} export function formatMaterialSize(){return '2 KB'} export function materialTypeLabel(){return 'PDF'} export function materialIcon(){return '<svg></svg>'}`}));
  await page.route('**/core/supabase-client.js*', route=>route.fulfill({contentType:'application/javascript',body:`const teacher={uploader_role:'teacher',is_published:true,resource_type:'document',storage_path:'test/lesson.pdf',file_name:'lesson.pdf',subject:'voice'};
    const rows=[{...teacher,id:'new',title:'Vocal warmup',created_at:'2026-12-15T10:00:00Z'},{...teacher,id:'old',title:'Piano score',created_at:'2026-12-12T10:00:00Z'},{...teacher,id:'own',title:'Practice recording',uploader_role:'student',student_profile_id:'student-test',created_at:'2026-12-14T10:00:00Z'}];
    const reads=['old'];
    export const supabase={storage:{from(){return {download:async()=>({data:new Blob(['test pdf'],{type:'application/pdf'}),error:null})}}},from(table){const q={select(){return q},eq(){return q},neq(){return q},is(){return q},order(){return q},limit(){return q},range(){return Promise.resolve({data:table==='classroom_materials'?rows:table==='student_material_reads'?reads.map(material_id=>({material_id})):[],error:null})},insert(item){if(table==='classroom_materials')rows.push({...item,created_at:'2026-12-16T12:00:00Z'});if(table==='student_material_reads')reads.push(item.material_id);return Promise.resolve({error:null});},then(resolve,reject){return Promise.resolve({data:[],count:0,error:null}).then(resolve,reject)}};return q},channel(){const q={on(){return q},subscribe(){return q}};return q},removeChannel(){}};`}));
  await page.route('https://cdnjs.cloudflare.com/ajax/libs/pdf.js/**/pdf.min.mjs',route=>route.fulfill({contentType:'application/javascript',headers:{'Access-Control-Allow-Origin':'*'},body:`export const GlobalWorkerOptions={}; export function getDocument(){const doc={numPages:3,async getPage(){return {getViewport({scale}){return {width:600*scale,height:800*scale}},render({canvasContext}){canvasContext.fillRect(0,0,10,10);return {promise:Promise.resolve(),cancel(){}}}}},async destroy(){}};return {promise:Promise.resolve(doc),async destroy(){}}}`}));
  await page.goto('/classroom/student-materials.html');
  const rows=page.locator('.student-library-row');
  await expect(rows).toHaveCount(3);
  await expect(rows.first()).toContainText('Vocal warmup');
  await page.locator('[data-library-filter="own"]').click();
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText('Practice recording');
  await page.locator('[data-library-filter="new"]').click();
  await expect(rows).toHaveCount(1);
  await rows.first().getByRole('button').click();
  await expect(page.locator('#studentPdfDialog')).toBeVisible();
  await expect(page.locator('#studentPdfCanvas')).toBeVisible();
  await expect(page.locator('#studentPdfPage')).toHaveText('1 / 3');
  await expect(rows).toHaveCount(0);
  expect(await page.evaluate(()=>window.__pdfDownloads||0)).toBe(0);
  await page.locator('#studentPdfNext').click();
  await expect(page.locator('#studentPdfPage')).toHaveText('2 / 3');
  await page.locator('#studentPdfZoomIn').click();
  await expect(page.locator('#studentPdfScale')).toHaveText('125%');
  await page.locator('#studentPdfDownload').click();
  await expect.poll(()=>page.evaluate(()=>window.__pdfDownloads||0)).toBe(1);
  await page.locator('#studentPdfClose').click();
  await expect(page.locator('#studentPdfDialog')).not.toBeVisible();
  await page.locator('[data-library-filter="all"]').click();
  await page.locator('#studentLibrarySearch').fill('piano');
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText('Piano score');
  await page.locator('#studentLibrarySearch').clear();
  await page.locator('#studentLibrarySort').selectOption('oldest');
  await expect(rows.first()).toContainText('Piano score');
  await expect(page.locator('#studentUploadDialog')).not.toBeVisible();
  await page.locator('#studentOpenUpload').click();
  await expect(page.locator('#studentUploadDialog')).toBeVisible();
  await page.locator('#studentMaterialFile').setInputFiles({name:'my new file.pdf',mimeType:'application/pdf',buffer:Buffer.from('test')});
  await page.locator('#studentMaterialUploadForm button[type="submit"]').click();
  await expect(page.locator('#studentUploadDialog')).not.toBeVisible();
  await expect(rows).toHaveCount(4);
  await expect(rows.first()).toContainText('my new file');
  await page.locator('[data-library-filter="own"]').click();
  await expect(rows).toHaveCount(2);
  await page.setViewportSize({width:390,height:844});
  await expect(page.locator('#studentLibrarySearch')).toBeVisible();
});

test('student help center searches, filters, expands answers and localizes', async ({ page }) => {
  await page.route('**/student-auth-context.js*', route=>route.fulfill({contentType:'application/javascript',body:`export async function getStudentContext(){return null} export async function initializeStudentPage(){}`}));
  await page.goto('/classroom/help-support.html');
  const faq=page.locator('.support-faq-item');
  await expect(faq).toHaveCount(13);
  const toggle=page.locator('#helpFaqToggle');
  await expect(toggle).toHaveAttribute('aria-expanded','false');
  await expect(faq.first()).not.toBeVisible();
  await toggle.click();
  await expect(faq.first()).toBeVisible();
  await expect(page.locator('.support-question[aria-expanded="true"]')).toHaveCount(0);
  await toggle.click();
  await expect(faq.first()).not.toBeVisible();
  await page.locator('[data-category="materials"]').click();
  await expect(toggle).toHaveAttribute('aria-expanded','true');
  await expect(faq).toHaveCount(3);
  await faq.first().locator('button.support-question').click();
  await expect(faq.first().locator('button.support-question')).toHaveAttribute('aria-expanded','true');
  await expect(faq.first().locator('.support-answer')).toBeVisible();
  await faq.nth(1).locator('button.support-question').click();
  await expect(faq.first().locator('button.support-question')).toHaveAttribute('aria-expanded','false');
  await expect(faq.nth(1).locator('button.support-question')).toHaveAttribute('aria-expanded','true');
  await expect(faq.first().locator('.support-answer')).not.toBeVisible();
  await faq.first().locator('button.support-question').click();
  await expect(faq.first().locator('a')).toHaveAttribute('href','./student-materials.html');
  await page.locator('#helpSearch').fill('zzzzzzz');
  await expect(page.locator('#helpEmpty')).toBeVisible();
  await page.locator('#helpReset').click();
  await expect(faq).toHaveCount(13);
  await page.locator('#helpSearch').fill('mikrofon');
  await expect(faq).toHaveCount(2);
  await page.locator('#helpSearch').clear();
  await page.locator('.language-trigger').click();
  await page.locator('.language-menu [data-lang="uk"]').click();
  await expect(page.locator('.support-heading h1')).toHaveText('Допомога та підтримка.');
  await expect(page.locator('.support-heading-dot')).toHaveText('.');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded','false');
  await page.locator('#helpSearch').fill('мікрофон');
  await expect(toggle).toHaveAttribute('aria-expanded','true');
  await expect(faq).toHaveCount(2);
  await expect(page.locator('#helpEmail')).toHaveAttribute('href',/^mailto:melodyvoice.no@mail.com\?subject=/);
});

test('student teaching room selects current or next authorized online lesson', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-16T12:15:00Z'));
  await page.route('**/student-auth-context.js*',route=>route.fulfill({contentType:'application/javascript',body:`export async function getStudentContext(){return {studentId:'student-test',studioId:'studio-test',userId:'user-test',timezone:'Europe/Oslo'}} export async function initializeStudentPage(){}`}));
  await page.route('**/core/supabase-client.js*',route=>route.fulfill({contentType:'application/javascript',body:`const base={studio_id:'studio-test',student_profile_id:'student-test',subject:'voice',delivery_mode:'online',status:'scheduled',duration_minutes:30};
     const rows=[{...base,id:'past',starts_at:'2026-12-16T10:00:00Z'},{...base,id:'cancelled',starts_at:'2026-12-16T12:00:00Z',status:'cancelled'},{...base,id:'physical',starts_at:'2026-12-16T12:00:00Z',delivery_mode:'in_person'},{...base,id:'current',starts_at:'2026-12-16T12:00:00Z',topic:'Current vocal lesson'},{...base,id:'next',starts_at:'2026-12-17T13:00:00Z',topic:'Next vocal lesson'},{...base,id:'other',student_profile_id:'other-student',starts_at:'2026-12-16T12:10:00Z'}];
     window.__roomRows=rows;
     export const supabase={from(table){const q={select(){return q},eq(){return q},neq(){return q},is(){return q},order(){return q},limit(){return q},range(){return Promise.resolve({data:table==='lessons'?rows:[],error:null})},then(resolve,reject){return Promise.resolve({data:[],count:0,error:null}).then(resolve,reject)}};return q},channel(){const q={on(){return q},subscribe(){return q}};return q},removeChannel(){}};`}));
  await page.goto('/classroom/student-lesson-room.html');
  const card=page.locator('#studentRoomCard');
  await expect(card).toBeVisible();
  await expect(card).toHaveAttribute('data-lesson-id','current');
  await expect(page.locator('#roomLessonState')).toHaveText('Planlagt nå');
  await expect(page.locator('#roomLessonTime')).toContainText('13:00');
  await expect(page.locator('a[href="./student-lesson-room.html"]')).toHaveAttribute('aria-current','page');
  await page.evaluate(()=>{window.__roomRows.find(row=>row.id==='current').status='cancelled';window.dispatchEvent(new Event('focus'));});
  await expect(card).toHaveAttribute('data-lesson-id','next');
  await expect(page.locator('#roomLessonState')).toHaveText('Neste nettundervisning');
  await page.evaluate(()=>{window.__roomRows.find(row=>row.id==='next').status='cancelled';window.dispatchEvent(new Event('focus'));});
  await expect(card).not.toBeVisible();
  await expect(page.locator('#roomEmptyTitle')).toHaveText('Ingen kommende nettundervisning');
  await page.evaluate(()=>{window.__roomRows.find(row=>row.id==='next').status='scheduled';window.dispatchEvent(new Event('focus'));});
  await expect(card).toHaveAttribute('data-lesson-id','next');
  await page.route('**/lesson.html?lesson_id=*',route=>route.fulfill({contentType:'text/html',body:'<title>Test room</title>'}));
  await page.locator('#roomJoinButton').click();
  await expect(page).toHaveURL(/lesson\.html\?lesson_id=next$/);
});


test('login role choice is clear, responsive and localized', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/classroom/login.html');
  const roles = page.locator('.demo-role-card');
  await expect(page.locator('h1')).toHaveCount(1);
  await expect(page.locator('h1')).toContainText('Velkommen');
  await expect(roles).toHaveCount(2);
  await expect(roles.nth(0)).toHaveAttribute('href', './student-login.html');
  await expect(roles.nth(1)).toHaveAttribute('href', './account.html');
  await page.locator('.language-trigger').click();
  await page.locator('.language-menu [data-lang="uk"]').click();
  await expect(page.locator('h1')).toContainText('Ласкаво просимо');
  await expect(roles.nth(0)).toContainText('Я учень');
  await page.setViewportSize({ width: 320, height: 740 });
  await expect(roles.nth(0)).toBeVisible();
  await expect(roles.nth(1)).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await roles.nth(0).click();
  await expect(page).toHaveURL(/\/classroom\/student-login\.html/);
});


test('teacher payment log requires the feature terms and supports auditable manual records', async ({ page }) => {
  const fakeSupabase = `
    const tables = {
      studio_members: [
        { id: 'teacher-member', studio_id: 'studio-test', user_id: 'teacher-test', role: 'owner', status: 'active' },
        { id: 'student-member', studio_id: 'studio-test', user_id: 'student-user', role: 'student', status: 'active' }
      ],
      student_profiles: [
        { id: 'student-test', studio_id: 'studio-test', studio_member_id: 'student-member', preferred_name: 'Anna', email: 'anna@example.test' }
      ],
      teacher_payment_log_acceptances: [],
      teacher_payment_records: []
    };
    let nextRecord = 1;
    function matches(row, filters) {
      return filters.every(filter => {
        if (filter.op === 'eq') return row[filter.key] === filter.value;
        if (filter.op === 'in') return filter.values.includes(row[filter.key]);
        if (filter.op === 'is') return row[filter.key] === filter.value;
        return true;
      });
    }
    function from(table) {
      let filters = [];
      let operation = 'select';
      let payload = null;
      let limit = null;
      const rows = tables[table] || [];
      const query = {
        select() { return query; },
        eq(key, value) { filters.push({ op: 'eq', key, value }); return query; },
        in(key, values) { filters.push({ op: 'in', key, values }); return query; },
        is(key, value) { filters.push({ op: 'is', key, value }); return query; },
        order() { return query; },
        limit(value) { limit = value; return query; },
        range(start, end) {
          const data = rows.filter(row => matches(row, filters)).slice(start, end + 1);
          return Promise.resolve({ data, error: null });
        },
        insert(value) {
          if (table === 'teacher_payment_log_acceptances') {
            if (!rows.some(row => row.terms_version === value.terms_version && row.user_id === value.user_id)) {
              rows.push({ id: 'acceptance-test', ...value, accepted_at: new Date().toISOString() });
            }
          } else if (table === 'teacher_payment_records') {
            rows.push({
              id: 'record-' + nextRecord++,
              ...value,
              created_at: new Date().toISOString(),
              updated_at: new Date().toISOString(),
              voided_at: null,
              void_reason: null
            });
          }
          return Promise.resolve({ error: null });
        },
        update(value) { operation = 'update'; payload = value; return query; },
        then(resolve, reject) {
          let data = rows.filter(row => matches(row, filters));
          if (operation === 'update') {
            for (const row of data) Object.assign(row, payload);
            data = null;
          }
          if (limit !== null && Array.isArray(data)) data = data.slice(0, limit);
          return Promise.resolve({ data, error: null }).then(resolve, reject);
        }
      };
      return query;
    }

    export const supabase = {
      auth: {
        getSession: async () => ({
          data: { session: { user: { id: 'teacher-test' } } },
          error: null
        }),
        onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
        signOut: async () => ({ error: null })
      },
      from
    };
  `;
  await page.route('**/assets/js/teacher-student-count.js*', route => route.fulfill({
    contentType: 'application/javascript', body: 'export {};'
  }));
  await page.route('**/assets/js/teacher-message-count.js*', route => route.fulfill({
    contentType: 'application/javascript', body: 'export {};'
  }));
  await page.route('**/core/supabase-client.js*', route => route.fulfill({
    status: 200,
    contentType: 'application/javascript',
    body: fakeSupabase
  }));

  await page.addInitScript(() => localStorage.setItem('melodyVoiceLanguage', 'uk'));
  await page.goto('/classroom/teacher-revenue.html');
  await expect(page.locator('#paymentTermsModal')).toBeVisible();
  await expect(page.locator('#paymentTermsCheck')).not.toBeChecked();
  await expect(page.locator('#acceptPaymentTerms')).toBeDisabled();
  await expect(page.locator('.payment-terms-check')).toContainText('Я прочитав');
  await expect(page.locator('.payment-terms-ack-note')).toContainText('тестове підтвердження');
  await expect(page.locator('#acceptPaymentTerms')).toContainText('Погоджуюся з чернеткою');

  await page.locator('#paymentTermsCheck').check();
  await page.locator('#acceptPaymentTerms').click();
  await expect(page.locator('#paymentTermsModal')).toBeHidden();
  await page.locator('.language-trigger').click();
  await page.locator('.language-menu [data-lang="no"]').click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'no');
  await expect(page.locator('#paymentLogEmpty')).toBeVisible();

  await page.locator('#openPaymentRecord').click();
  await expect(page.locator('#paymentRecordModal')).toBeVisible();
  await page.locator('#paymentRecordStudent').selectOption('student-test');
  await page.locator('#paymentRecordAmount').fill('1500');
  await page.locator('#paymentRecordCurrency').selectOption('NOK');
  await page.locator('#paymentRecordDate').fill('2026-12-18');
  await page.locator('#paymentRecordMethod').selectOption('bank_transfer');
  await page.locator('#paymentRecordNote').fill('Monthly lesson package');
  await page.locator('#savePaymentRecord').click();

  const row = page.locator('#paymentLogRows tr').first();
  await expect(row).toContainText('Anna');
  await expect(row).toContainText('Bankoverføring');
  await expect(row.locator('.payment-log-amount')).toContainText(/1.?500/);
  await expect(row.locator('.payment-log-state')).toContainText('Registrert av deg');

  await row.locator('[data-edit-payment]').click();
  await page.locator('#paymentRecordAmount').fill('1600');
  await page.locator('#savePaymentRecord').click();
  await expect(page.locator('#paymentLogRows tr').first().locator('.payment-log-amount')).toContainText(/1.?600/);

  page.on('dialog', dialog => dialog.accept('Duplicate entry entered by mistake'));
  await page.locator('#paymentLogRows tr').first().locator('[data-void-payment]').click();
  await expect(page.locator('#paymentLogRows tr').first()).toHaveClass(/is-voided/);
  await expect(page.locator('#paymentLogRows tr').first().locator('.payment-log-state')).toContainText('Annullert');
  await expect(page.locator('#paymentLogSummary')).toContainText('0');
});
