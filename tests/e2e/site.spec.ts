import { expect, test } from '@playwright/test';

test('articles are readable without JavaScript and have no public source links or comment composer', async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto('/');
  await expect(page.locator('.story-row')).toHaveCount(10);
  await page.locator('.story-content h2 a').first().click();
  await expect(page.locator('article h1')).toContainText('AIエージェント');
  await expect(page.locator('.prose h2')).toHaveCount(4);
  await expect(page.getByText('コメントは現在受け付けていません。')).toBeVisible();
  await expect(page.locator('textarea')).toHaveCount(0);
  expect(await page.locator('main').innerText()).not.toMatch(/GeekNews|긱뉴스|news\.hada\.io/);
  expect(await page.locator('main a[href^="http"]').count()).toBe(0);
  await context.close();
});

test('search supports Japanese, keyword filtering, no-results state, and clearing', async ({ page }) => {
  await page.goto('/search/?q=TypeScript');
  await expect(page.locator('.story-row:visible')).toHaveCount(1);
  await expect(page.locator('.story-row:visible')).toContainText('API');
  await page.getByLabel('検索キーワード').fill('存在しない検索語句12345');
  await expect(page.getByText('記事が見つかりませんでした')).toBeVisible();
  await page.getByRole('button', { name: '検索をクリア' }).click();
  await expect(page.locator('.story-row:visible')).toHaveCount(14);
  await page.getByLabel('トピックで絞り込み').selectOption('ai');
  await expect(page.locator('.story-row:visible')).toHaveCount(3);
});

test('bookmarks persist between pages and reloads and can be removed', async ({ page }) => {
  await page.goto('/');
  const first = page.locator('.story-row').first();
  const title = await first.locator('h2').innerText();
  await first.locator('[data-bookmark]').click();
  await expect(first.locator('[data-bookmark]')).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('link', { name: '保存した記事', exact: true }).click();
  await expect(page.locator('.story-row:visible')).toHaveCount(1);
  await expect(page.locator('.story-row:visible h2')).toHaveText(title);
  await page.reload();
  await expect(page.locator('.story-row:visible')).toHaveCount(1);
  await page.locator('.story-row:visible [data-bookmark]').click();
  await expect(page.getByText('保存した記事はありません。')).toBeVisible();
});

test('navigation, pagination, topics, and latest order work', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: '次のページ', exact: true }).click();
  await expect(page).toHaveURL(/\/page\/2\/$/);
  await expect(page.locator('.story-row')).toHaveCount(4);
  await page.getByRole('link', { name: '新着', exact: true }).click();
  await expect(page.locator('.story-row h2').first()).toContainText('静的');
  await page.getByRole('link', { name: 'トピック', exact: true }).click();
  await page.getByRole('link', { name: /AI・機械学習/ }).click();
  await expect(page.locator('.story-row')).toHaveCount(3);
});

test('invalid saved data is preserved instead of being silently replaced', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('untitled:saved:v1', 'unreadable-existing-data'));
  await page.goto('/');
  await page.locator('.story-row [data-bookmark]').first().click();
  await expect(page.locator('#toast')).toContainText('変更していません');
  expect(await page.evaluate(() => localStorage.getItem('untitled:saved:v1'))).toBe('unreadable-existing-data');
});

test('administrator can edit and persist a local draft without changing published articles', async ({ page }) => {
  await page.goto('/admin/');
  await expect(page.getByText('ローカルプレビューです。', { exact: false })).toBeVisible();
  await page.getByRole('button', { name: '＋ 新しい記事' }).click();
  await page.getByLabel('タイトル', { exact: true }).fill('保存して確認するテスト記事');
  await page.getByLabel('記事のURL', { exact: true }).fill('test-draft');
  await page.getByLabel('一覧に表示する概要').fill('ブラウザーに保存した下書きの確認です。');
  await page.getByLabel('本文', { exact: false }).fill('## 下書き\n\n実際の公開記事には影響しません。');
  await page.getByRole('button', { name: '変更を保存' }).click();
  await expect(page.locator('.admin-feedback')).toContainText('このブラウザーに保存しました');
  await page.reload();
  await page.getByRole('button', { name: /保存して確認するテスト記事/ }).click();
  await expect(page.getByLabel('タイトル', { exact: true })).toHaveValue('保存して確認するテスト記事');
  await page.goto('/');
  await expect(page.locator('main')).not.toContainText('保存して確認するテスト記事');
});

test('unsaved edits are preserved when leaving is cancelled and raw HTML is not executed', async ({ page }) => {
  await page.goto('/admin/');
  await page.locator('.admin-list-item').first().click();
  await page.getByLabel('タイトル', { exact: true }).fill('まだ保存していない変更');
  page.once('dialog', async (dialog) => { await dialog.dismiss(); });
  await page.locator('.admin-list-item').nth(1).click();
  await expect(page.getByLabel('タイトル', { exact: true })).toHaveValue('まだ保存していない変更');
  await page.getByLabel('本文', { exact: false }).fill('## プレビュー\n\n<img src=x onerror="window.__unsafe = true">\n\n<script>window.__unsafe = true</script>');
  await page.getByRole('button', { name: 'プレビュー', exact: true }).click();
  await expect(page.locator('.editor-preview img')).toHaveCount(0);
  await expect(page.locator('.editor-preview script')).toHaveCount(0);
});

for (const width of [320, 390, 768, 1024, 1440]) {
  test('responsive layout stays within the viewport at ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/');
    await expect(page.locator('.story-content h2').first()).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.locator('.story-content h2 a').first().click();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await expect(page.locator('article h1')).toBeVisible();
  });
}
