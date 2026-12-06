import { categories, site } from '../config.ts';
import { pageHref } from './pagination.ts';
import type { ArticleSummary } from './types.ts';

export interface SitemapEntry {
  path: string;
  lastmod?: string;
}

export const sitemapPageSize = 5000;

export function articleHref(id: string): string {
  return '/articles/' + encodeURIComponent(id) + '/';
}

export function articleImageHref(id: string): string {
  return '/og/articles/' + encodeURIComponent(id) + '.png';
}

export function serializeJsonLd(value: Record<string, unknown>): string {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

export function siteStructuredData(base: URL) {
  return [
    {
      '@type': 'Organization',
      '@id': new URL('/#organization', base).href,
      name: site.name,
      url: base.href,
      logo: {
        '@type': 'ImageObject',
        url: new URL('/brand/icon-512.png', base).href,
        width: 512,
        height: 512,
      },
      publishingPrinciples: new URL('/guidelines/', base).href,
    },
    {
      '@type': 'WebSite',
      '@id': new URL('/#website', base).href,
      url: base.href,
      name: site.name,
      description: site.description,
      inLanguage: site.language,
      publisher: { '@id': new URL('/#organization', base).href },
    },
  ];
}

export function articleStructuredData(article: ArticleSummary, base: URL) {
  const url = new URL(articleHref(article.id), base).href;
  return {
    '@type': 'NewsArticle',
    '@id': url + '#article',
    url,
    headline: article.title,
    description: article.description,
    inLanguage: site.language,
    datePublished: article.publishedAt,
    dateModified: article.modifiedAt,
    articleSection: categories.find((category) => category.id === article.category)?.label,
    keywords: article.tags.join(', '),
    timeRequired: 'PT' + article.readingMinutes + 'M',
    isAccessibleForFree: true,
    mainEntityOfPage: { '@id': url + '#webpage' },
    author: {
      '@type': 'Organization',
      '@id': new URL('/about/#editorial', base).href,
      name: site.editorialName,
      url: new URL('/about/#editorial', base).href,
    },
    publisher: { '@id': new URL('/#organization', base).href },
  };
}

export function breadcrumbStructuredData(items: { name: string; path: string }[], base: URL) {
  return {
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: item.name,
      item: new URL(item.path, base).href,
    })),
  };
}

export function collectionStructuredData(articles: readonly Pick<ArticleSummary, 'id' | 'title'>[], start: number, total: number, canonical: URL) {
  return {
    '@type': 'ItemList',
    '@id': canonical.href + '#articles',
    itemListOrder: 'https://schema.org/ItemListOrderDescending',
    numberOfItems: total,
    itemListElement: articles.map((article, index) => ({
      '@type': 'ListItem',
      position: start + index + 1,
      item: {
        '@type': 'NewsArticle',
        '@id': new URL(articleHref(article.id), canonical).href + '#article',
        url: new URL(articleHref(article.id), canonical).href,
        headline: article.title,
      },
    })),
  };
}

export function sitemapEntries(articles: readonly ArticleSummary[]): SitemapEntry[] {
  const published = articles.filter((article) => !article.sample);
  if (!published.length) return [];
  const feeds = [
    { base: '', articles: published },
    { base: '/latest', articles: [...published].sort((a, b) => b.publishedAt.localeCompare(a.publishedAt)) },
    ...categories.map((category) => ({ base: '/topics/' + category.id, articles: published.filter((article) => article.category === category.id) })),
  ];
  return [
    { path: '/about/' },
    { path: '/guidelines/' },
    { path: '/topics/' },
    ...feeds.flatMap((feed) => Array.from({ length: Math.ceil(feed.articles.length / site.pageSize) }, (_, index) => ({
      path: pageHref(index + 1, feed.base),
      lastmod: feed.articles.slice(index * site.pageSize, (index + 1) * site.pageSize)
        .reduce((latest, article) => article.modifiedAt > latest ? article.modifiedAt : latest, ''),
    }))),
    ...published.map((article) => ({ path: articleHref(article.id), lastmod: article.modifiedAt })),
  ];
}

export function sitemapChunks(entries: SitemapEntry[]): SitemapEntry[][] {
  return Array.from({ length: Math.ceil(entries.length / sitemapPageSize) }, (_, index) => entries.slice(index * sitemapPageSize, (index + 1) * sitemapPageSize));
}

export function escapeXml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => {
    switch (character) {
      case '&': return '&amp;';
      case '<': return '&lt;';
      case '>': return '&gt;';
      case '"': return '&quot;';
      default: return '&apos;';
    }
  });
}

export function sitemapXml(entries: SitemapEntry[], base: URL): string {
  return '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'
    + entries.map((entry) => '<url><loc>' + escapeXml(new URL(entry.path, base).href) + '</loc>'
      + (entry.lastmod ? '<lastmod>' + escapeXml(entry.lastmod) + '</lastmod>' : '') + '</url>').join('')
    + '</urlset>\n';
}

export function sitemapIndexXml(chunks: SitemapEntry[][], base: URL): string {
  return '<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'
    + chunks.map((_, index) => '<sitemap><loc>' + escapeXml(new URL('/sitemaps/' + index + '.xml', base).href) + '</loc></sitemap>').join('')
    + '</sitemapindex>\n';
}
