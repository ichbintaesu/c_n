import { load } from 'cheerio';
import { queryHtml } from './network.ts';
import type { HtmlResponse } from './network.ts';

export interface DiscoveredArticle {
  externalId: string;
  title: string;
  originUrl: string;
  publishedAt: string;
}

export function normalizeOrigin(input: string): string | null {
  try {
    const url = new URL(input);
    if (url.protocol !== 'https:' || url.username || url.password) return null;
    if (url.hostname === 'news.hada.io' || url.hostname.endsWith('.news.hada.io')) return null;
    const keys = [...url.searchParams.keys()];
    if (keys.some((key) => /^(access_token|api_?key|token|authorization|signature)$/i.test(key))) return null;
    for (const key of keys) {
      if (/^utm_/i.test(key) || ['fbclid', 'gclid'].includes(key.toLowerCase())) url.searchParams.delete(key);
    }
    url.hash = '';
    return url.href;
  } catch {
    return null;
  }
}

export function parseListing(html: string) {
  const $ = load(html);
  const times: string[] = [];
  const articles: DiscoveredArticle[] = [];
  $('.topic_row').each((_, element) => {
    const row = $(element);
    const publishedAt = row.find('time[datetime]').first().attr('datetime');
    if (!publishedAt || !Number.isFinite(Date.parse(publishedAt))) return;
    times.push(new Date(publishedAt).toISOString());
    const externalId = row.attr('data-topic-state-id');
    const title = row.find('h2').first().text().trim();
    const href = row.find('a.topic-title-link').first().attr('href');
    if (!externalId || !/^\d+$/.test(externalId) || !title || !href || /^(Ask|Show)\s+GN\b/i.test(title)) return;
    const originUrl = normalizeOrigin(href);
    if (!originUrl) return;
    articles.push({ externalId, title, originUrl, publishedAt: new Date(publishedAt).toISOString() });
  });
  return { articles, oldest: times.sort()[0] ?? null };
}

export async function collectRecent(options: {
  since: Date;
  until: Date;
  maxPages?: number;
  queryPage?: (url: string) => Promise<HtmlResponse>;
}): Promise<DiscoveredArticle[]> {
  const result = new Map<string, DiscoveredArticle>();
  const origins = new Set<string>();
  const queryPage = options.queryPage ?? queryHtml;
  const since = options.since.getTime();
  const until = options.until.getTime();
  if (!Number.isFinite(since) || !Number.isFinite(until) || since >= until) throw new Error('invalid_collection_window');
  for (const page of Array.from({ length: options.maxPages ?? 20 }, (_, index) => index + 1)) {
    const url = 'https://news.hada.io/newest' + (page > 1 ? '?page=' + page : '');
    const { html } = await queryPage(url);
    const parsed = parseListing(html);
    if (!parsed.oldest) throw new Error('listing_format_changed');
    for (const article of parsed.articles) {
      const published = Date.parse(article.publishedAt);
      if (published <= since || published > until || origins.has(article.originUrl)) continue;
      result.set(article.externalId, article);
      origins.add(article.originUrl);
    }
    if (Date.parse(parsed.oldest) <= since) return [...result.values()];
  }
  throw new Error('collection_window_not_fully_covered');
}

export function extractOriginal(html: string): { title: string; text: string } {
  const $ = load(html);
  $('script,style,nav,header,footer,aside,form,iframe,noscript').remove();
  const title = $('meta[property="og:title"]').attr('content') ?? $('h1').first().text() ?? '';
  const article = $('article').first();
  const main = $('main').first();
  const root = article.length ? article : main.length ? main : $('body');
  root.find('p,h1,h2,h3,li,pre').each((_, node) => { $(node).append('\n\n'); });
  const text = root.text().replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim().slice(0, 35000);
  if (text.length < 500) throw new Error('original_content_too_short');
  return { title: title.trim().slice(0, 250), text };
}
