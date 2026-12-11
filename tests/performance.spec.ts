import { test, expect } from '@playwright/test';

test('loads and searches a large technical chapter', async ({ page }) => {
  await page.goto('/');
  const sections = Array.from({ length: 240 }, (_, i) => {
    const n = i + 1;
    const diagram =
      n % 2 === 0
        ? '\n\n```mermaid\nsequenceDiagram\nClient->>Leader: Append entry\nLeader->>Replica: Replicate\nReplica-->>Leader: Ack\n```'
        : '\n\n```mermaid\nflowchart LR\nLeader --> Log\nLog --> FollowerA\nLog --> FollowerB\n```';
    return (
      '## Replication checkpoint ' +
      n +
      '\n\n' +
      'The leader appends each change to its log before sending it to followers. A follower can acknowledge receipt before the change is applied locally. During failover, require a new term and track the committed index separately from the applied index. ' +
      'Depending on the quorum and failure model, a client may need a read barrier to distinguish a fresh result from a stale one.\n\n' +
      '```sql\nSELECT replica_id, applied_index\nFROM cluster_progress\nWHERE term = ' +
      n +
      '\nORDER BY applied_index DESC;\n```\n\n' +
      '| Signal | Interpretation |\n|---|---|\n| Commit lag | Acknowledgment awaits the configured quorum |\n| Apply lag | A replica is behind committed changes |' +
      diagram
    );
  });
  const source = '# Replication handbook\n\n' + sections.join('\n\n');
  await page.getByRole('button', { name: 'Import materials', exact: true }).last().click();
  const [file] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.getByRole('button', { name: 'Choose files' }).click(),
  ]);
  await file.setFiles({ name: 'replication-handbook.md', mimeType: 'text/markdown', buffer: Buffer.from(source) });
  await expect(page.getByRole('heading', { name: 'Import preview' })).toBeVisible();
  const start = Date.now();
  await page.getByRole('button', { name: 'Import to library' }).click();
  await expect(page.getByRole('heading', { name: 'Replication handbook', exact: true })).toBeVisible();
  const opened = Date.now();
  await page.keyboard.press('Control+k');
  await page.getByRole('textbox', { name: 'Search workspace' }).fill('replication checkpoint 240');
  await expect(page.locator('.search-results').getByRole('button').first()).toContainText(
    'Replication checkpoint 240',
  );
  const found = Date.now();
  await page.keyboard.press('Escape');
  const measurements = await page.locator('.paper-scroll').evaluate(async (pane) => {
    const measure = Element.prototype.getBoundingClientRect;
    let reads = 0;
    Element.prototype.getBoundingClientRect = function () {
      if (this.id.startsWith('section-')) reads++;
      return measure.call(this);
    };
    try {
      for (let i = 1; i <= 24; i++) {
        pane.scrollTop = 125 * i;
        await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      }
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      return reads;
    } finally {
      Element.prototype.getBoundingClientRect = measure;
    }
  });
  const warmStart = Date.now();
  await page.keyboard.press('Control+k');
  await page.getByRole('textbox', { name: 'Search workspace' }).fill('replication checkpoint 240');
  await expect(page.locator('.search-results').getByRole('button').first()).toContainText(
    'Replication checkpoint 240',
  );
  const warm = Date.now();
  expect(measurements).toBeLessThan(300);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Replication checkpoint 240', exact: true })).toBeVisible();
  console.log(
    'Large chapter:',
    source.length,
    'characters, 240 sections, 240 code blocks, 240 tables, 240 diagrams.',
  );
  console.log('Open after import:', opened - start, 'ms. Search (including index):', found - opened, 'ms.');
  console.log(
    'Scroll heading geometry reads:',
    measurements,
    'across 24 scroll steps. Repeat search:',
    warm - warmStart,
    'ms.',
  );
});
