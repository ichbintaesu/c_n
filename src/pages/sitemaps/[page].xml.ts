import type { APIRoute } from 'astro';
import { getIndexableSummaries } from '../../lib/articles';
import { sitemapChunks, sitemapEntries, sitemapXml } from '../../lib/seo';

export const GET: APIRoute = async ({ params, site }) => {
  const page = Number(params.page);
  if (!Number.isSafeInteger(page) || String(page) !== params.page || page < 0) return new Response(null, { status: 404 });
  const entries = sitemapChunks(sitemapEntries(await getIndexableSummaries()))[page];
  if (!entries) return new Response(null, { status: 404 });
  return new Response(sitemapXml(entries, new URL('/', site)), { headers: { 'Content-Type': 'application/xml; charset=utf-8' } });
};
