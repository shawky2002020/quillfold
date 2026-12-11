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
  expect(await page.locator('.paper').evaluate((el) => getComputedStyle(el).animationName)).toBe('none');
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

test('renames the Unfiled group and restores a removed folder on a narrow phone', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto('/');
  await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('button', { name: 'Library' }).tap();
  const main = page.getByRole('main');
  await main.getByRole('button', { name: 'Import materials' }).tap();
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.getByRole('button', { name: 'Choose files' }).tap(),
  ]);
  await chooser.setFiles({
    name: 'reading.md',
    mimeType: 'text/markdown',
    buffer: Buffer.from('# Weekend reading'),
  });
  await page.getByRole('button', { name: 'Import to library' }).tap();
  await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('button', { name: 'Library' }).tap();
  await main.getByRole('button', { name: 'Unfiled', exact: true }).tap();
  await main.getByRole('textbox', { name: 'New name for Unfiled' }).fill('Inbox');
  await main.getByRole('button', { name: 'Save name' }).tap();
  await main.getByRole('button', { name: 'Delete folder Inbox' }).tap();
  await expect(main.getByRole('heading', { name: 'Inbox', exact: true })).toHaveCount(0);
  const undo = page.getByRole('button', { name: 'Undo workspace edit' });
  expect((await undo.boundingBox())?.width).toBeGreaterThanOrEqual(44);
  await undo.tap();
  await expect(main.getByRole('button', { name: /Weekend reading.*min read/ })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
});
