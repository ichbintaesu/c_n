import { describe, expect, it } from 'vitest';
import { load } from 'cheerio';
import { resolveSiteUrl, site } from '../src/config.ts';
import { articleStructuredData, serializeJsonLd, sitemapChunks, sitemapEntries, sitemapIndexXml, sitemapXml } from '../src/lib/seo.ts';
import type { ArticleSummary } from '../src/lib/types.ts';

const base = new URL('https://untitled-news.jp/');
const article: ArticleSummary = {
  id: 'test-article',
  title: '日本語の技術ニュース',
  description: '記事の概要です。',
  category: 'ai',
  tags: ['LLM'],
  publishedAt: '2026-11-30T03:10:00.000Z',
  modifiedAt: '2026-12-02T03:10:00.000Z',
  readingMinutes: 4,
  order: 1,
  sample: false,
};

describe('site URL configuration', () => {
  it('keeps local previews available and normalizes a live origin', () => {
    expect(resolveSiteUrl(undefined).href).toBe('http://localhost:4321/');
    expect(resolveSiteUrl('https://untitled-news.jp', true).href).toBe(base.href);
    expect(resolveSiteUrl('https://ニュース.jp', true).hostname).toBe(new URL('https://ニュース.jp').hostname);
  });

  it.each([
    undefined, '', 'http://untitled-news.jp', 'https://localhost', 'https://127.0.0.1',
    'https://[::1]', 'https://news.local', 'https://news.test', 'https://example.com',
    'https://untitled-news.jp:444', 'https://untitled-news.jp/articles/',
    'https://untitled-news.jp/?preview=1', 'https://untitled-news.jp/#preview',
    'https://.jp', 'https://news..jp', 'https://-news.jp', 'https://news-.jp',
    'https://' + 'a'.repeat(64) + '.jp', 'https://' + Array.from({ length: 4 }, () => 'a'.repeat(63)).join('.') + '.jp',
  ])('rejects an incomplete or noncanonical live URL: %s', (value) => {
    expect(() => resolveSiteUrl(value, true)).toThrow(/PUBLIC_SITE_URL/);
  });

  it('does not repeat an invalid configured value in errors', () => {
    expect(() => resolveSiteUrl('https://untitled-news.jp/unexpected-private-path', true)).toThrow(/PUBLIC_SITE_URL/);
    try {
      resolveSiteUrl('https://untitled-news.jp/unexpected-private-path', true);
    } catch (error) {
      expect(String(error)).not.toContain('unexpected-private-path');
    }
  });
});

it('serializes untrusted headlines as data without allowing an inline script escape', () => {
  const value = { headline: '</script><img src=x onerror=alert(1)> 日本語\u2028\u2029', nested: { quote: '"<&' } };
  const serialized = serializeJsonLd(value);
  expect(serialized).not.toContain('<');
  expect(serialized).not.toContain('\u2028');
  expect(serialized).not.toContain('\u2029');
  expect(JSON.parse(serialized)).toEqual(value);
});

it('describes the visible article and editorial organization with actual publication dates', () => {
  expect(articleStructuredData(article, base)).toMatchObject({
    '@type': 'NewsArticle',
    headline: article.title,
    datePublished: article.publishedAt,
    dateModified: article.modifiedAt,
    mainEntityOfPage: { '@id': base.href + 'articles/test-article/#webpage' },
    author: { '@type': 'Organization', name: site.editorialName, url: base.href + 'about/#editorial' },
    publisher: { '@id': base.href + '#organization' },
    isAccessibleForFree: true,
  });
});

it('includes every real feed page and excludes samples and utility URLs from sitemaps', () => {
  const articles = Array.from({ length: 13 }, (_, index) => ({
    ...article,
    id: 'article-' + index,
    publishedAt: new Date(Date.UTC(2026, 10, 30, 0, 13 - index)).toISOString(),
    modifiedAt: index >= 10 ? '2026-12-01T03:10:00.000Z' : article.modifiedAt,
  }));
  const entries = sitemapEntries([...articles, { ...article, id: 'sample-article', sample: true }]);
  const paths = entries.map((entry) => entry.path);
  expect(new Set(paths).size).toBe(paths.length);
  expect(paths).toEqual(expect.arrayContaining(['/', '/page/2/', '/latest/', '/latest/page/2/', '/topics/ai/', '/topics/ai/page/2/']));
  expect(paths.filter((path) => ['/topics/design/', '/admin/', '/saved/', '/search/', '/articles/sample-article/'].includes(path))).toEqual([]);
  expect(entries.find((entry) => entry.path === '/page/2/')?.lastmod).toBe('2026-12-01T03:10:00.000Z');
  expect(entries.find((entry) => entry.path === '/articles/article-0/')?.lastmod).toBe(article.modifiedAt);
  expect(sitemapEntries([{ ...article, sample: true }])).toEqual([]);
});

it('splits a growing sitemap without losing URLs and writes well-formed absolute XML', () => {
  const entries = Array.from({ length: 5001 }, (_, index) => ({ path: '/articles/test-' + index + '/', lastmod: article.modifiedAt }));
  const chunks = sitemapChunks(entries);
  expect(chunks.map((chunk) => chunk.length)).toEqual([5000, 1]);
  const index = load(sitemapIndexXml(chunks, base), { xmlMode: true });
  expect(index('loc').toArray().map((element) => index(element).text())).toEqual([base.href + 'sitemaps/0.xml', base.href + 'sitemaps/1.xml']);
  const xml = load(sitemapXml(chunks[1] ?? [], base), { xmlMode: true });
  expect(xml('url loc').text()).toBe(base.href + 'articles/test-5000/');
  expect(xml('lastmod').text()).toBe(article.modifiedAt);
  expect(sitemapXml([{ path: '/?a=1&b=2' }], base)).toContain('?a=1&amp;b=2');
});
