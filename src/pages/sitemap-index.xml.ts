import type { APIRoute } from 'astro';
import { getIndexableSummaries } from '../lib/articles';
import { sitemapChunks, sitemapEntries, sitemapIndexXml } from '../lib/seo';

export const GET: APIRoute = async ({ site }) => new Response(
  sitemapIndexXml(sitemapChunks(sitemapEntries(await getIndexableSummaries())), new URL('/', site)),
  { headers: { 'Content-Type': 'application/xml; charset=utf-8' } },
);
