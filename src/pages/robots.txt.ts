import type { APIRoute } from 'astro';
import { getIndexableSummaries } from '../lib/articles';

export const GET: APIRoute = async ({ site }) => {
  const indexable = (await getIndexableSummaries()).length > 0;
  return new Response(
    'User-agent: *\nAllow: /\n' + (indexable ? 'Sitemap: ' + new URL('/sitemap-index.xml', site).href + '\n' : ''),
    { headers: { 'Content-Type': 'text/plain; charset=utf-8' } },
  );
};
