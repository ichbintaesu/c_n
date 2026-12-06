import { QueryClient } from '@tanstack/query-core';
import { pageHref } from './pagination';

const queries = new QueryClient();

export async function queryFeedPage(base: string, revision: string, page: number): Promise<string> {
  return queries.query({
    queryKey: ['feed', 'page', base, revision, page],
    staleTime: Infinity,
    retry: false,
    networkMode: 'always',
    queryFn: async ({ signal }) => {
      const response = await fetch(pageHref(page, base), { signal, headers: { Accept: 'text/html' } });
      if (!response.ok || !response.headers.get('Content-Type')?.includes('text/html')) throw new Error('feed_page_unavailable');
      return response.text();
    },
  });
}
