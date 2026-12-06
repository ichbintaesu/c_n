import { createHash } from 'node:crypto';
import { expect, test } from '@playwright/test';

test('static pages provide unique metadata, self canonicals, and explicit preview indexing rules', async ({ page }) => {
  const titles = new Set<string>();
  const descriptions = new Set<string>();
  for (const path of ['/', '/page/2/', '/latest/', '/latest/page/2/', '/topics/', '/topics/ai/', '/about/', '/guidelines/']) {
    await page.goto(path + '?tracking=ignored');
    const title = await page.title();
    const description = await page.locator('meta[name="description"]').getAttribute('content');
    expect(titles.has(title)).toBe(false);
    expect(descriptions.has(description ?? '')).toBe(false);
    titles.add(title);
    descriptions.add(description ?? '');
    expect(new URL(await page.locator('link[rel="canonical"]').getAttribute('href') ?? '').pathname).toBe(path);
    expect(new URL(await page.locator('link[rel="canonical"]').getAttribute('href') ?? '').search).toBe('');
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex,follow');
    await expect(page.locator('h1')).toHaveCount(1);
    await expect(page.locator('html')).toHaveAttribute('lang', 'ja');
  }
});

test('article JSON-LD matches visible metadata, escapes safely, and satisfies the production CSP', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
  await page.goto('/articles/ai-code-review/');
  const script = await page.locator('script[type="application/ld+json"]').textContent() ?? '';
  const graph: unknown = JSON.parse(script);
  expect(graph).toMatchObject({
    '@context': 'https://schema.org',
    '@graph': expect.arrayContaining([
      expect.objectContaining({ '@type': 'NewsArticle', headline: await page.locator('article h1').innerText() }),
      expect.objectContaining({ '@type': 'BreadcrumbList' }),
    ]),
  });
  const hash = 'sha256-' + createHash('sha256').update(script).digest('base64');
  await expect(page.locator('meta[http-equiv="Content-Security-Policy"]')).toHaveAttribute('content', new RegExp(hash.replace(/[+]/g, '\\+')));
  await expect(page.locator('a[rel="author"]')).toHaveAttribute('href', '/about/#editorial');
  expect(await page.locator('.related-articles a').count()).toBeGreaterThan(0);
  expect(errors).toEqual([]);
});

test('social previews and icons are real local PNGs with the advertised dimensions', async ({ page, request }) => {
  await page.goto('/articles/ai-code-review/');
  await expect(page.locator('meta[name="twitter:card"]')).toHaveAttribute('content', 'summary_large_image');
  const image = new URL(await page.locator('meta[property="og:image"]').getAttribute('content') ?? '');
  const response = await request.get(image.pathname + image.search);
  expect(response.status()).toBe(200);
  expect(response.headers()['content-type']).toContain('image/png');
  const bytes = await response.body();
  expect(bytes.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
  expect([bytes.readUInt32BE(16), bytes.readUInt32BE(20)]).toEqual([1200, 630]);
  for (const size of [48, 180, 512]) {
    const icon = await request.get('/brand/icon-' + size + '.png');
    expect(icon.status()).toBe(200);
    const data = await icon.body();
    expect([data.readUInt32BE(16), data.readUInt32BE(20)]).toEqual([size, size]);
  }
});

test('samples are absent from syndication and robots allows noindex pages to be read', async ({ page, request }) => {
  const robots = await request.get('/robots.txt');
  expect(await robots.text()).not.toContain('Disallow: /search/');
  expect(await robots.text()).not.toContain('Sitemap:');
  const sitemap = await request.get('/sitemap-index.xml');
  expect(await sitemap.text()).not.toContain('<loc>');
  const feed = await request.get('/rss.xml');
  expect(await feed.text()).not.toContain('<item>');
  const missing = await page.goto('/articles/does-not-exist/');
  expect(missing?.status()).toBe(404);
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex,follow');
});
