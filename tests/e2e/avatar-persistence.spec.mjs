import { test, expect } from "@playwright/test";

const teacherEmail = process.env.E2E_TEACHER_EMAIL?.trim();
const teacherPassword = process.env.E2E_TEACHER_PASSWORD;

async function loginTeacher(page) {
  await page.goto("/classroom/account.html");
  await page.locator("#showLogin").click();
  await page.locator("#accountEmail").fill(teacherEmail);
  await page.locator("#accountPassword").fill(teacherPassword);
  await page.locator("#accountSubmit").click();
  await expect(page).toHaveURL(/teacher-dashboard\\.html/, { timeout: 60000 });
}

async function openTeacherSettings(page) {
  await page.goto("/classroom/teacher-settings.html");
  await expect(page.locator("#teacherAvatarChoose")).toBeVisible({ timeout: 30000 });
  await expect(page.locator("#teacherAvatarFile")).toBeAttached();
}

test("teacher avatar uploads to DEV storage and survives a fresh sign-in", async ({ page, browserName }) => {
  test.skip(browserName !== "chromium", "The real Supabase storage check runs once in Chromium.");
  test.skip(!teacherEmail || !teacherPassword, "Configure E2E_TEACHER_EMAIL and E2E_TEACHER_PASSWORD for a dedicated DEV teacher account.");

  let uploadStored = false;
  try {
    await loginTeacher(page);
    await openTeacherSettings(page);

    const avatarImages = page.locator("[data-teacher-avatar] img");
    test.skip(await avatarImages.count() > 0, "Use a dedicated DEV teacher account with no pre-existing avatar to avoid overwriting user data.");

    const tinyPng = Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/XjsAAAAASUVORK5CYII=",
      "base64"
    );
    await page.locator("#teacherAvatarFile").setInputFiles({
      name: "classroom-avatar-test.png",
      mimeType: "image/png",
      buffer: tinyPng
    });

    const savedImage = page.locator("[data-teacher-avatar] img").first();
    await expect(savedImage).toBeVisible({ timeout: 30000 });
    await expect.poll(() => savedImage.evaluate((img) => img.complete && img.naturalWidth > 0)).toBe(true);
    const savedUrl = await savedImage.getAttribute("src");
    expect(savedUrl).toContain("/storage/v1/object/public/teacher-avatars/");
    uploadStored = true;

    await expect(page.locator("#teacherAvatarStatus")).toContainText(/Profilbildet er oppdatert|profile picture updated|профільне фото оновлено|фото профиля обновлено/i);

    await page.locator("[data-classroom-logout]").first().click();
    await expect(page).toHaveURL(/index\\.html\\?logged_out=1/, { timeout: 30000 });

    await loginTeacher(page);
    await openTeacherSettings(page);
    await expect(page.locator("[data-teacher-avatar] img").first()).toHaveAttribute("src", savedUrl, { timeout: 30000 });

  } finally {
    if (uploadStored) {
      try {
        if (!page.url().includes("/teacher-settings.html")) {
          if (/index\\.html\\?logged_out=1|account\\.html/.test(page.url())) {
            await loginTeacher(page);
          }
          await openTeacherSettings(page);
        }
        const removeButton = page.locator("#teacherAvatarRemove");
        if (await removeButton.isVisible()) {
          await removeButton.click();
          await expect(page.locator("[data-teacher-avatar] img")).toHaveCount(0, { timeout: 30000 });
        }
      } catch (error) {
        console.error("Could not clean up the temporary E2E avatar:", error?.message || error);
      }
    }
  }
});
