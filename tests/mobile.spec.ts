import { devices, expect, test } from '@playwright/test';

test.use({ ...devices['iPhone 13'], defaultBrowserType: 'chromium' });

test('phone navigation, reading sheet, and reduced motion work at touch size', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  const tabs = page.getByRole('navigation', { name: 'Main navigation' });
  await expect(tabs.getByRole('button', { name: 'Reader' })).toHaveAttribute('aria-current', 'page');
  const rect = await tabs.boundingBox();
  const viewport = page.viewportSize()!;
  expect((rect?.y ?? 0) + (rect?.height ?? 0)).toBeCloseTo(viewport.height, 0);
  expect(await page.locator('.paper').evaluate(el => getComputedStyle(el).animationName)).toBe('none');
  await page.getByRole('button', { name: 'Open document outline' }).tap();
  const sidebar = page.getByRole('complementary', { name: 'Reader sidebar' });
  await expect(sidebar).toBeVisible();
  const sheet = await sidebar.boundingBox();
  expect(sheet?.width).toBeGreaterThan(370);
  await sidebar.getByRole('button', { name: 'Partial failures', exact: true }).tap();
  await expect(sidebar).toBeHidden();
  await expect(page.getByRole('heading', { name: 'Partial failures' })).toBeVisible();
  await tabs.getByRole('button', { name: 'Revision' }).tap();
  await expect(page.getByRole('heading', { name: 'Revision center' })).toBeVisible();
  await page.getByRole('button', { name: 'New flashcard' }).tap();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.getByRole('button', { name: 'Close dialog' }).tap();
  await tabs.getByRole('button', { name: 'Library' }).tap();
  await expect(page.getByRole('heading', { name: 'Your materials' })).toBeVisible();
});
