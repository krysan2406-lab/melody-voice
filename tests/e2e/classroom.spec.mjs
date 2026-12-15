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
