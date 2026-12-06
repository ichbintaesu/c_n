import { expect, test } from '@playwright/test';
import type { APIRequestContext, Page } from '@playwright/test';
import { load } from 'cheerio';

async function articleIds(page: Page): Promise<string[]> {
  return page.locator('[data-feed-list] > .story-row').evaluateAll((rows) => rows.map((row) => row.getAttribute('data-article-id') ?? ''));
}

async function archiveIds(request: APIRequestContext, base: string): Promise<string[]> {
  const ids: string[] = [];
  for (const path of [base + '/', base + '/page/2/']) {
    const response = await request.get(path);
    const html = load(await response.text());
    ids.push(...html('[data-feed-list] > .story-row').toArray().map((row) => html(row).attr('data-article-id') ?? ''));
  }
  return ids;
}

async function growingArchives(page: Page, request: APIRequestContext): Promise<string[]> {
  const response = await request.get('/');
  const template = await response.text();
  const ids = Array.from({ length: 37 }, (_, index) => 'fixture-' + index);
  await page.route('**/*', async (route) => {
    const path = new URL(route.request().url()).pathname;
    const match = /^\/(?:page\/(\d+)\/)?$/.exec(path);
    if (!match) {
      await route.continue();
      return;
    }
    const pageNumber = Number(match[1] ?? 1);
    const start = (pageNumber - 1) * 10;
    const html = load(template);
    const main = html('[data-responsive-feed]');
    main.attr('data-feed-total', String(ids.length)).attr('data-feed-start', String(start)).attr('data-feed-revision', 'growing-archive-fixture');
    const list = main.find('[data-feed-list]');
    const row = list.find('.story-row').first().clone();
    list.empty().attr('start', String(start + 1));
    for (const [offset, id] of ids.slice(start, start + 10).entries()) {
      const entry = row.clone();
      entry.attr('data-article-id', id);
      entry.find('.story-rank').text(String(start + offset + 1) + '.');
      entry.find('h2 a').attr('href', '/articles/' + id + '/').text('検証記事 ' + (start + offset + 1));
      entry.find('.story-description').text('画面の高さに合わせて、次の記事まで続けて読みます。');
      entry.find('[data-bookmark]').attr('data-bookmark', id);
      list.append(entry);
    }
    main.find('.previous-page').attr('href', pageNumber === 2 ? '/' : '/page/' + Math.max(1, pageNumber - 1) + '/');
    main.find('.next-page').attr('href', '/page/' + (pageNumber + 1) + '/');
    if (pageNumber > 1) main.find('.previous-page').removeAttr('hidden');
    if (start + 10 >= ids.length) main.find('.next-page').attr('hidden', '');
    await route.fulfill({ status: 200, contentType: 'text/html', body: html.html() });
  });
  return ids;
}

for (const colorScheme of ['light', 'dark']) {
  test(colorScheme + ' list keeps ten articles on small screens and fills tall screens', async ({ page }) => {
    await page.emulateMedia({ colorScheme: colorScheme === 'dark' ? 'dark' : 'light' });
    const errors: string[] = [];
    page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
    await page.setViewportSize({ width: 390, height: 740 });
    await page.goto('/');
    await expect(page.locator('[data-responsive-feed]')).toHaveAttribute('data-feed-ready', 'true');
    await expect(page.locator('[data-feed-list] > .story-row')).toHaveCount(10);
    const firstId = (await articleIds(page))[0];
    await page.setViewportSize({ width: 1440, height: 1500 });
    await expect.poll(async () => (await articleIds(page)).length).toBeGreaterThan(10);
    const count = (await articleIds(page)).length;
    expect(count).toBeLessThan(14);
    expect((await articleIds(page))[0]).toBe(firstId);
    const bounds = await page.locator('.site-footer').boundingBox();
    expect(Math.abs((bounds?.y ?? 0) + (bounds?.height ?? 0) - 1500)).toBeLessThanOrEqual(1);
    const graph: unknown = JSON.parse(await page.locator('script[type="application/ld+json"]').textContent() ?? '{}');
    expect(graph).toMatchObject({ '@graph': expect.arrayContaining([
      expect.objectContaining({ '@type': 'ItemList', itemListElement: expect.arrayContaining([expect.objectContaining({ position: count })]) }),
    ]) });
    await page.setViewportSize({ width: 1440, height: 2000 });
    await expect(page.locator('[data-feed-list] > .story-row')).toHaveCount(14);
    await expect(page.locator('.next-page')).toBeHidden();
    await page.setViewportSize({ width: 390, height: 740 });
    await expect(page.locator('[data-feed-list] > .story-row')).toHaveCount(10);
    expect((await articleIds(page))[0]).toBe(firstId);
    await expect(page.locator('.feed-measure')).toHaveCount(0);
    expect(errors).toEqual([]);
  });
}

for (const base of ['', '/latest']) {
  test('responsive next and previous cover articles without gaps on ' + (base || '/'), async ({ page, request }) => {
    const expected = await archiveIds(request, base);
    await page.setViewportSize({ width: 1440, height: 1500 });
    await page.goto(base + '/');
    await expect(page.locator('[data-responsive-feed]')).toHaveAttribute('data-feed-ready', 'true');
    const first = await articleIds(page);
    expect(first.length).toBeGreaterThan(10);
    expect(first.length).toBeLessThan(expected.length);
    expect(first).toEqual(expected.slice(0, first.length));
    const bookmark = page.locator('[data-feed-list] > .story-row').last().locator('[data-bookmark]');
    await bookmark.click();
    await expect(bookmark).toHaveAttribute('aria-pressed', 'true');
    const savedId = first.at(-1);
    await page.getByRole('link', { name: '次のページ', exact: true }).click();
    await expect.poll(async () => articleIds(page)).toEqual(expected.slice(first.length));
    const second = await articleIds(page);
    expect([...first, ...second]).toEqual(expected);
    expect(new Set([...first, ...second]).size).toBe(expected.length);
    await expect(page.locator('.next-page')).toBeHidden();
    await page.getByRole('link', { name: '前のページ', exact: true }).click();
    await expect.poll(async () => articleIds(page)).toEqual(first);
    await expect(page.locator('[data-article-id="' + savedId + '"] [data-bookmark]')).toHaveAttribute('aria-pressed', 'true');
    expect(new URL(await page.locator('link[rel="canonical"]').getAttribute('href') ?? '').hash).toBe('');
  });
}

test('a resize preserves a focused article and its bookmark before reducing the list', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1500 });
  await page.goto('/');
  await expect(page.locator('[data-responsive-feed]')).toHaveAttribute('data-feed-ready', 'true');
  const ids = await articleIds(page);
  const lastId = ids.at(-1);
  const button = page.locator('[data-article-id="' + lastId + '"] [data-bookmark]');
  await button.click();
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(button).toBeFocused();
  await expect(button).toHaveAttribute('aria-pressed', 'true');
  expect((await articleIds(page))[0]).toBe(ids[0]);
  await page.locator('.wordmark').focus();
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  await page.setViewportSize({ width: 1440, height: 850 });
  await expect(page.locator('[data-feed-list] > .story-row')).toHaveCount(10);
  await page.setViewportSize({ width: 1440, height: 1500 });
  await expect(button).toHaveAttribute('aria-pressed', 'true');
});

test('focus continues to the new articles when a resize hides the next link', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1500 });
  await page.goto('/');
  await expect(page.locator('[data-responsive-feed]')).toHaveAttribute('data-feed-ready', 'true');
  const before = await articleIds(page);
  await page.locator('.next-page').focus();
  await expect(page.locator('.next-page')).toBeFocused();
  await page.setViewportSize({ width: 1440, height: 2000 });
  await expect(page.locator('[data-feed-list] > .story-row')).toHaveCount(14);
  const after = await articleIds(page);
  await expect(page.locator('[data-article-id="' + after[before.length] + '"] h2 a')).toBeFocused();
  await expect(page.locator('.next-page')).toBeHidden();
});

for (const failure of ['unavailable', 'new-publication']) {
  test('keeps the static list usable when an extra page is ' + failure, async ({ page, request }) => {
    const response = await request.get('/page/2/');
    const html = (await response.text()).replace(/data-feed-revision="[^"]+"/, 'data-feed-revision="another-publication"');
    await page.route('**/page/2/', async (route) => {
      await route.fulfill(failure === 'unavailable'
        ? { status: 503, contentType: 'text/html', body: 'Unavailable' }
        : { status: 200, contentType: 'text/html', body: html });
    });
    await page.setViewportSize({ width: 1440, height: 2000 });
    await page.goto('/');
    await expect(page.locator('[data-responsive-feed]')).toHaveAttribute('data-feed-ready', 'true');
    await expect(page.locator('[data-feed-list] > .story-row')).toHaveCount(10);
    await expect(page.locator('.next-page')).toBeVisible();
    expect(new URL(await page.locator('.next-page').getAttribute('href') ?? '', page.url()).pathname).toBe('/page/2/');
  });
}

test('a growing feed spans several archives without gaps in either direction', async ({ page, request }) => {
  const expected = await growingArchives(page, request);
  await page.setViewportSize({ width: 1440, height: 1700 });
  await page.goto('/');
  const batches: string[][] = [];
  for (let step = 0; step < 6; step += 1) {
    await expect(page.locator('[data-responsive-feed]')).toHaveAttribute('data-feed-ready', 'true');
    batches.push(await articleIds(page));
    if (!await page.locator('.next-page').isVisible()) break;
    await page.locator('.next-page').click();
  }
  expect(batches.flat()).toEqual(expected);
  expect(batches.length).toBeGreaterThan(2);
  for (const batch of batches.slice(0, -1).toReversed()) {
    await page.locator('.previous-page').click();
    await expect.poll(async () => articleIds(page)).toEqual(batch);
  }
  await expect(page.locator('.previous-page')).toBeHidden();
});

test('a pending resize cannot replace a newer reading position', async ({ page, request }) => {
  const expected = await growingArchives(page, request);
  const gate: { release?: () => void } = {};
  const paused = new Promise<void>((resolve) => { gate.release = resolve; });
  await page.route('**/page/4/', async (route) => {
    await paused;
    await route.fallback();
  });
  await page.setViewportSize({ width: 1440, height: 1400 });
  await page.goto('/page/2/#start=15');
  await expect(page.locator('[data-responsive-feed]')).toHaveAttribute('data-feed-ready', 'true');
  expect((await articleIds(page))[0]).toBe('fixture-15');
  const pending = page.waitForRequest('**/page/4/');
  await page.setViewportSize({ width: 1440, height: 2200 });
  await pending;
  await page.locator('.previous-page').click();
  await expect.poll(async () => articleIds(page)).toEqual(expected.slice(0, 15));
  const completed = page.waitForResponse('**/page/4/');
  gate.release?.();
  await completed;
  await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
  expect(await articleIds(page)).toEqual(expected.slice(0, 15));
});
