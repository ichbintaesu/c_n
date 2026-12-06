import { default as rss } from '@astrojs/rss';
import type { APIRoute } from 'astro';
import { getIndexableSummaries } from '../lib/articles';
import { site } from '../config';

export const GET: APIRoute = async ({ site: siteUrl }) => {
  const articles = await getIndexableSummaries();
  return rss({
    title: site.name,
    description: site.description,
    site: new URL('/', siteUrl),
    items: articles
      .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt))
      .map((article) => ({
        title: article.title,
        description: article.description,
        pubDate: new Date(article.publishedAt),
        link: '/articles/' + article.id + '/',
      })),
    customData: '<language>ja</language>',
  });
};
