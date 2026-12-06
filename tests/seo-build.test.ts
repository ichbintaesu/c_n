import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { cp, mkdir, mkdtemp, readFile, readdir, realpath, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { load } from 'cheerio';
import { stringify } from 'yaml';
import { z } from 'zod';
import { expect, it } from 'vitest';

const execute = promisify(execFile);
const origin = 'https://untitled-news.jp';

it('builds an indexable live site with consistent article metadata, archives, RSS, and sitemaps', async () => {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'untitled-seo-')));
  for (const name of ['src', 'public', 'package.json', 'astro.config.mjs', 'tsconfig.json']) {
    await cp(resolve(name), join(root, name), { recursive: true });
  }
  for (const name of ['node_modules', 'assets']) await symlink(resolve(name), join(root, name), 'dir');
  const content = join(root, 'src/content/articles/seo-fixtures');
  await mkdir(content, { recursive: true });
  for (const index of Array.from({ length: 14 }, (_, index) => index)) {
    const metadata = {
      title: 'SEO検証記事 ' + index,
      description: '日本語の記事メタデータと公開範囲の検証です。' + index,
      category: 'ai',
      tags: ['LLM'],
      publishedAt: '2026-11-30T03:10:00.000Z',
      modifiedAt: '2026-12-01T04:20:00.000Z',
      readingMinutes: 3,
      order: 14 - index,
      status: index === 13 ? 'draft' : 'published',
      sample: false,
    };
    await writeFile(join(content, 'seo-check-' + index + '.md'), '---\n' + stringify(metadata) + '---\n\n## 検証本文\n\n技術ニュースの公開ページです。\n', 'utf8');
  }
  await execute(process.execPath, [resolve('node_modules/astro/bin/astro.mjs'), 'build', '--root', root], {
    cwd: root,
    env: {
      PATH: process.env.PATH ?? '',
      ASTRO_TELEMETRY_DISABLED: '1',
      PUBLIC_CONTENT_MODE: 'live',
      PUBLIC_SITE_URL: origin,
    },
    timeout: 60000,
    maxBuffer: 8 * 1024 * 1024,
  });
  const output = join(root, 'dist');
  const article = load(await readFile(join(output, 'articles/seo-check-0/index.html'), 'utf8'));
  expect(article('meta[name="robots"]').attr('content')).toContain('index,follow');
  expect(article('meta[name="robots"]').attr('content')).not.toContain('noindex');
  expect(article('link[rel="canonical"]').attr('href')).toBe(origin + '/articles/seo-check-0/');
  expect(article('meta[property="article:modified_time"]').attr('content')).toBe('2026-12-01T04:20:00.000Z');
  expect(article('.article-updated time').attr('datetime')).toBe('2026-12-01T04:20:00.000Z');
  const graph = z.object({ '@graph': z.array(z.object({ '@type': z.string() }).passthrough()) })
    .parse(JSON.parse(article('script[type="application/ld+json"]').text()))['@graph'];
  expect(graph.find((node) => node['@type'] === 'NewsArticle')).toMatchObject({
    datePublished: '2026-11-30T03:10:00.000Z',
    dateModified: '2026-12-01T04:20:00.000Z',
    headline: article('article h1').text(),
  });
  const category = load(await readFile(join(output, 'topics/ai/page/2/index.html'), 'utf8'));
  expect(category('.story-row')).toHaveLength(3);
  expect(category('title').text()).toContain('2ページ目');
  expect(category('link[rel="canonical"]').attr('href')).toBe(origin + '/topics/ai/page/2/');
  const sitemap = load(await readFile(join(output, 'sitemaps/0.xml'), 'utf8'), { xmlMode: true });
  const urls = sitemap('url loc').toArray().map((element) => sitemap(element).text());
  expect(urls).toEqual(expect.arrayContaining([origin + '/', origin + '/page/2/', origin + '/topics/ai/page/2/', origin + '/articles/seo-check-12/']));
  expect(urls.some((url) => /\/admin\/|\/search\/|\/saved\/|ai-code-review|seo-check-13/.test(url))).toBe(false);
  expect(sitemap('url').filter((_, element) => sitemap(element).find('loc').text() === origin + '/articles/seo-check-0/').find('lastmod').text()).toBe('2026-12-01T04:20:00.000Z');
  const index = load(await readFile(join(output, 'sitemap-index.xml'), 'utf8'), { xmlMode: true });
  expect(index('sitemap loc').text()).toBe(origin + '/sitemaps/0.xml');
  const feed = load(await readFile(join(output, 'rss.xml'), 'utf8'), { xmlMode: true });
  expect(feed('item')).toHaveLength(13);
  expect(await readFile(join(output, 'robots.txt'), 'utf8')).toContain('Sitemap: ' + origin + '/sitemap-index.xml');
  expect(existsSync(join(output, 'articles/ai-code-review'))).toBe(false);
  expect(existsSync(join(output, 'articles/seo-check-13'))).toBe(false);
  expect(existsSync(join(output, 'og/articles/seo-check-0.png'))).toBe(true);
  expect((await readdir(output, { recursive: true })).some((path) => /\.(ttf|otf|woff2?)$/.test(path))).toBe(false);
}, 90000);
