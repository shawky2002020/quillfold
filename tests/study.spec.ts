import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { BlobReader, BlobWriter, TextReader, ZipWriter } from '@zip.js/zip.js';

const tinyPng = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jIsQAAAAASUVORK5CYII=',
  'base64',
);

async function importFiles(page: Page, files: { name: string; mimeType: string; buffer: Buffer }[]) {
  await page.getByRole('button', { name: 'Import materials', exact: true }).last().click();
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.getByRole('button', { name: 'Choose files' }).click(),
  ]);
  await chooser.setFiles(files);
  await expect(page.getByRole('heading', { name: 'Import preview' })).toBeVisible();
  await page.getByRole('button', { name: 'Import to library' }).click();
}

async function selectText(page: Page, text: string) {
  await page.locator('.markdown-body').evaluate((root, value) => {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const index = node.textContent?.indexOf(value) ?? -1;
      if (index < 0) continue;
      const range = document.createRange();
      range.setStart(node, index);
      range.setEnd(node, index + value.length);
      window.getSelection()?.removeAllRanges();
      window.getSelection()?.addRange(range);
      return;
    }
    throw new Error('Selection text missing');
  }, text);
}

test('undoes and redoes inline names, draft changes, and one-click folder removal', async ({ page }) => {
  await page.goto('/');
  const main = page.getByRole('main');
  const undo = page.getByRole('button', { name: 'Undo workspace edit' });
  const redo = page.getByRole('button', { name: 'Redo workspace edit' });
  await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('button', { name: 'Library' }).click();
  await main.getByRole('button', { name: 'System Design', exact: true }).click();
  await main.getByRole('textbox', { name: 'New name for System Design' }).fill('Systems');
  await page.keyboard.press('Enter');
  await expect(main.getByRole('heading', { name: 'Systems', exact: true })).toBeVisible();
  await main.getByRole('button', { name: 'Rename Distributed Systems', exact: true }).click();
  await main.getByRole('textbox', { name: 'New name for Distributed Systems' }).fill('Distributed notes');
  await main.getByRole('button', { name: 'Save name' }).click();
  await expect(main.getByRole('button', { name: /Distributed notes.*min read/ })).toBeVisible();
  await undo.click();
  await expect(main.getByRole('button', { name: /Distributed Systems.*min read/ })).toBeVisible();
  await redo.click();
  await main.getByRole('button', { name: /Distributed notes.*min read/ }).click();
  await page.getByRole('button', { name: 'Edit document', exact: true }).click();
  const source = page.getByRole('textbox', { name: 'Markdown source' });
  const original = await source.inputValue();
  await source.fill('# Edited Markdown\n\nCheck draft history.');
  await source.press('Control+z');
  await expect(source).toHaveValue(original);
  await page.getByRole('button', { name: 'Redo draft edit' }).click();
  await page.getByRole('button', { name: 'Save document' }).click();
  await expect(page.getByRole('heading', { name: 'Edited Markdown' })).toBeVisible();
  await undo.click();
  await expect(page.getByRole('heading', { name: 'Distributed Systems', exact: true })).toBeVisible();
  await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('button', { name: 'Library' }).click();
  await main.getByRole('button', { name: 'Delete folder Systems', exact: true }).click();
  await expect(main.getByRole('heading', { name: 'Systems', exact: true })).toHaveCount(0);
  await page.getByRole('status').getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(main.getByRole('button', { name: /Distributed notes.*min read/ })).toBeVisible();
  await redo.click();
  await expect(main.getByRole('heading', { name: 'Systems', exact: true })).toHaveCount(0);
});

test('adds a local sticky note with the shortcut and a second note from Search', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Distributed Systems', exact: true })).toBeVisible();
  await selectText(page, 'keeping shared state consistent');
  await page.keyboard.press('Control+Alt+m');
  await expect(page.getByRole('dialog')).toContainText('keeping shared state consistent');
  await page.getByLabel('Your note').fill('Check the consistency trade-off.');
  await page.getByRole('button', { name: 'Save note' }).click();
  await expect(page.getByRole('button', { name: /Open margin note.*consistency trade-off/ })).toBeVisible();
  await selectText(page, 'network latency');
  await page.keyboard.press('Control+k');
  await page.getByPlaceholder('Find a term, note, or flashcard…').fill('Add comment');
  await page.getByRole('button', { name: /Add comment to selection/ }).click();
  await expect(page.getByRole('dialog')).toContainText('network latency');
  await page.getByLabel('Your note').fill('Relate latency to tail behavior.');
  await page.getByRole('button', { name: 'Save note' }).click();
  await page.getByRole('button', { name: 'Undo workspace edit' }).click();
  await page.getByRole('button', { name: 'Redo workspace edit' }).click();
  await expect(page.getByRole('status')).toContainText('Edit redone');
  await page.reload();
  await page.getByRole('button', { name: /Notes/ }).click();
  await expect(page.getByText('Check the consistency trade-off.')).toBeVisible();
  await expect(page.getByText('Relate latency to tail behavior.')).toBeVisible();
});

test('imports, highlights, creates and reviews a card, restores reading and exports a backup', async ({
  page,
  browser,
  baseURL,
}) => {
  await page.goto('/');
  const markdown =
    '# Reliable writes\n\n## Retries\n\nRetries are safe when requests carry an idempotency key.\n\n' +
    Array.from(
      { length: 16 },
      (_, i) =>
        '## Failure scenario ' +
        (i + 1) +
        '\n\nThe client records the request identifier and checks the operation before retrying.\n\n' +
        'A client timeout gives no guarantee about the server outcome. '.repeat(7),
    ).join('\n');
  await importFiles(page, [{ name: 'reliable.md', mimeType: 'text/markdown', buffer: Buffer.from(markdown) }]);
  await expect(page.getByRole('heading', { name: 'Reliable writes', exact: true })).toBeVisible();
  await selectText(page, 'an idempotency key');
  await page.getByRole('button', { name: 'Highlight · Important', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('Highlight saved');
  await selectText(page, 'an idempotency key');
  await page.getByRole('button', { name: 'Flashcard', exact: true }).click();
  await page.getByLabel('Question').fill('What makes these requests safe to retry?');
  await expect(page.getByLabel('Reference answer')).toHaveValue('an idempotency key');
  await page.getByRole('button', { name: 'Save flashcard' }).click();
  await page.getByRole('button', { name: 'Revision', exact: true }).click();
  await page.getByRole('button', { name: 'Start session' }).click();
  await page.getByLabel('Your answer').fill('An idempotency key');
  await page.getByRole('button', { name: 'Reveal answer' }).click();
  await page.getByRole('button', { name: 'Good', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Session complete' })).toBeVisible();

  await page.getByRole('button', { name: 'Reader', exact: true }).click();
  await page.getByRole('button', { name: 'Failure scenario 9', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Failure scenario 9', exact: true })).toHaveAttribute(
    'aria-current',
    'location',
  );
  await expect
    .poll(() => page.evaluate(() => document.querySelector('.paper-scroll')?.scrollTop))
    .toBeGreaterThan(500);
  await page.waitForTimeout(350);
  await page.evaluate(() => history.replaceState({}, '', location.pathname));
  await page.reload();
  await expect(page.getByRole('button', { name: 'Failure scenario 9', exact: true })).toHaveAttribute(
    'aria-current',
    'location',
  );
  await page.getByRole('button', { name: /^Notes/ }).click();
  await expect(page.getByRole('button', { name: 'an idempotency key', exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Export workspace' }).click(),
  ]);
  const path = await download.path();
  expect(path).toBeTruthy();
  const context = await browser.newContext();
  const restored = await context.newPage();
  await restored.goto(baseURL!);
  await restored.getByRole('button', { name: 'Settings', exact: true }).click();
  const [chooser] = await Promise.all([
    restored.waitForEvent('filechooser'),
    restored.getByRole('button', { name: 'Restore backup', exact: true }).click(),
  ]);
  await chooser.setFiles({
    name: 'workspace.json',
    mimeType: 'application/json',
    buffer: await import('node:fs/promises').then((fs) => fs.readFile(path!)),
  });
  await restored.getByRole('button', { name: 'Restore workspace', exact: true }).click();
  await expect(restored.getByRole('heading', { name: 'Reliable writes', exact: true })).toBeAttached();
  await restored.getByRole('button', { name: /^Notes/ }).click();
  await expect(restored.getByRole('button', { name: 'an idempotency key', exact: true })).toBeVisible();
  await context.close();
});

test('resolves ZIP assets, renders Arabic and technical Markdown, and strips active HTML', async ({ page }) => {
  await page.goto('/');
  const writer = new ZipWriter(new BlobWriter(), { useWebWorkers: false });
  const markdown =
    '# Storage Layout\n\nتتكون قاعدة البيانات من صفحات.\n\n$$\nR + W > N\n$$\n\n' +
    '| Page | Size |\n| --- | --- |\n| Data | 8 KiB |\n\n' +
    '![Segment image](./assets/segment.png)\n\n[Next lesson](./Second.md#segments)\n\n' +
    '<details><summary>Reveal answer</summary><p>Log segments</p></details>\n\n' +
    '<script>document.body.dataset.active = "present"</script>\n<img src="unknown.png" onerror="document.body.dataset.active = &quot;present&quot;">\n\n' +
    '[Unsafe link](javascript:alert)\n\nA footnote.[^storage]\n\n[^storage]: Segment notes.';
  await writer.add('Databases/Storage.md', new TextReader(markdown), { level: 0 });
  await writer.add(
    'Databases/Second.md',
    new TextReader('# Database segments\n\n## Segments\n\nAppend-only segment files.'),
    { level: 0 },
  );
  await writer.add('Databases/assets/segment.png', new BlobReader(new Blob([new Uint8Array(tinyPng)])), {
    level: 0,
  });
  const zip = await writer.close();
  await importFiles(page, [
    { name: 'lessons.zip', mimeType: 'application/zip', buffer: Buffer.from(await zip.arrayBuffer()) },
  ]);
  await expect(page.getByRole('heading', { name: 'Storage Layout', exact: true })).toBeVisible();
  await expect(page.getByText('تتكون قاعدة البيانات من صفحات.')).toHaveCSS('direction', 'rtl');
  await expect(page.locator('.katex-display')).toBeVisible();
  await expect(page.getByRole('table')).toBeVisible();
  await expect(page.getByRole('img', { name: 'Segment image' })).toHaveAttribute(
    'src',
    /^data:image\/png;base64,/,
  );
  await expect(page.locator('body')).not.toHaveAttribute('data-active');
  await expect(page.getByText('Unsafe link')).not.toHaveAttribute('href');
  await page.getByText('Reveal answer', { exact: true }).click();
  await expect(page.getByText('Log segments', { exact: true })).toBeVisible();
  const footnote = page.getByRole('link', { name: '1', exact: true });
  await footnote.click();
  const footnoteHref = await footnote.getAttribute('href');
  await expect(page.locator(footnoteHref!)).toContainText('Segment notes.');
  await page.getByRole('link', { name: 'Next lesson' }).click();
  await expect(page.getByRole('heading', { name: 'Segments', exact: true })).toBeVisible();
});

test('searches by keyboard, follows a deep section, and switches focus mode', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('heading', { name: 'Distributed Systems', exact: true }).waitFor();
  await page.keyboard.press('Control+k');
  await page.getByRole('textbox', { name: 'Search workspace' }).fill('quorums');
  await expect(page.locator('.search-results').getByRole('button').first()).toContainText('Quorums');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Quorums', exact: true })).toBeVisible();
  await expect(page).toHaveURL(/section=quorums/);
  await page.getByRole('button', { name: 'Enter focus mode' }).click();
  await expect(page.getByRole('complementary', { name: 'Library sidebar' })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('complementary', { name: 'Library sidebar' })).toBeVisible();
  await page.keyboard.press('Alt+ArrowRight');
  await expect(page.getByRole('heading', { name: 'Failure handling', exact: true })).toBeVisible();
});

test('keeps notes on reimport and reattaches an unresolved selection', async ({ page }) => {
  await page.goto('/');
  await importFiles(page, [
    {
      name: 'quorum.md',
      mimeType: 'text/markdown',
      buffer: Buffer.from('# Quorum notes\n\n## Reads\n\nA read quorum intersects the write quorum.'),
    },
  ]);
  await selectText(page, 'intersects the write quorum');
  await page.getByRole('button', { name: 'Add a note', exact: true }).click();
  await page.getByLabel('Your note').fill('Explain why the overlap matters.');
  await page.getByRole('button', { name: 'Save note' }).click();
  await expect(page.getByRole('button', { name: /Open margin note/ })).toBeVisible();

  await page.getByRole('button', { name: 'Import materials', exact: true }).last().click();
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.getByRole('button', { name: 'Choose files' }).click(),
  ]);
  await chooser.setFiles({
    name: 'quorum.md',
    mimeType: 'text/markdown',
    buffer: Buffer.from('# Quorum notes\n\n## Reads\n\nRead and write quorums share at least one replica.'),
  });
  await page.getByLabel('1 duplicate file').selectOption('update');
  await page.getByRole('button', { name: 'Import to library' }).click();
  await page.getByRole('button', { name: /^Notes/ }).click();
  await expect(page.getByText('Needs reattachment', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Reattach', exact: true }).click();
  await selectText(page, 'share at least one replica');
  await page.getByRole('button', { name: 'Attach here', exact: true }).click();
  await expect(page.getByRole('button', { name: 'share at least one replica' })).toBeVisible();
  await expect(page.getByText('Explain why the overlap matters.')).toBeVisible();
  await expect(page.getByText('Needs reattachment', { exact: true })).toHaveCount(0);
});

test('loads the production reader and its diagram offline', async ({ page, context }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Distributed Systems', exact: true })).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller)), { timeout: 20_000 })
    .toBe(true);
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Distributed Systems', exact: true })).toBeVisible();
  await expect(page.locator('.offline-label')).toBeVisible();
  await page.locator('.diagram').scrollIntoViewIfNeeded();
  await expect(page.locator('.diagram-view img')).toBeAttached();
});

test('organizes a collection and records a timed session', async ({ page }) => {
  await page.goto('/');
  await page
    .getByRole('navigation', { name: 'Main navigation' })
    .getByRole('button', { name: 'Library', exact: true })
    .click();
  await page.getByRole('button', { name: 'New collection' }).click();
  await page.getByLabel('Name', { exact: true }).fill('Interview practice');
  await page.getByRole('checkbox', { name: 'API Design' }).check();
  await page.getByRole('button', { name: 'Save collection' }).click();
  await expect(page.getByRole('heading', { name: 'Interview practice' })).toBeVisible();
  await page.getByRole('button', { name: /API Design.*min read/ }).click();
  await expect(page.getByRole('heading', { name: 'API Design', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Open study tools' }).click();
  await page.getByRole('button', { name: 'Start session' }).click();
  await expect(page.locator('.timer-display')).not.toHaveText('25:00');
  await page.getByRole('button', { name: 'Finish session' }).click();
  await page.getByRole('button', { name: 'Close dialog' }).click();
  await page.getByRole('button', { name: 'Progress', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Your progress' })).toBeVisible();
  await expect(page.locator('.history-row').filter({ hasText: 'API Design' })).toBeVisible();
});

test('keeps desktop, tablet, and phone layouts within the viewport', async ({ page }) => {
  for (const [width, height] of [
    [1440, 900],
    [820, 1050],
    [390, 844],
  ]) {
    await page.setViewportSize({ width, height });
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Distributed Systems', exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    if (width < 1020) {
      await page.getByRole('button', { name: 'Open document outline', exact: true }).click();
      await expect(page.getByRole('navigation', { name: 'Document sections' })).toBeVisible();
      await page.getByRole('button', { name: 'The big picture', exact: true }).click();
      await expect(page.getByRole('heading', { name: 'The big picture', exact: true })).toBeVisible();
      await expect(page.locator('.diagram-view img')).toBeAttached();
    }
    if (width < 720) {
      await page.getByRole('button', { name: 'Open library menu' }).click();
      await expect(page.getByRole('complementary', { name: 'Library sidebar' })).toBeVisible();
      await page.getByRole('button', { name: 'Close library menu', exact: true }).last().click();
    }
    if (width === 1440) {
      const result = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
        .analyze();
      expect(
        result.violations.map((item) => ({ id: item.id, targets: item.nodes.map((node) => node.target) })),
      ).toEqual([]);
    }
  }
});
