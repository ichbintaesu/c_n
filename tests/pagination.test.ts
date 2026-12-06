import { expect, it } from 'vitest';
import { readAllById } from '../src/lib/pagination.ts';

it('exports every article beyond the backend response limit using a stable cursor', async () => {
  const articles = Array.from({ length: 1001 }, (_, index) => ({ id: String(index + 1).padStart(6, '0'), title: 'Article ' + index }));
  const requests: (string | null)[] = [];
  const result = await readAllById(async (after, limit) => {
    requests.push(after);
    return { data: articles.filter((article) => !after || article.id > after).slice(0, limit), error: null };
  });
  expect(result).toHaveLength(1001);
  expect(new Set(result.map((article) => article.id)).size).toBe(1001);
  expect(result.at(-1)?.id).toBe('001001');
  expect(requests).toEqual([null, '000500', '001000']);
});

it('fails the entire export when a later page is unavailable instead of replacing content with a partial set', async () => {
  const firstPage = [{ id: '001' }, { id: '002' }];
  await expect(readAllById(async (after) => after
    ? { data: null, error: { message: 'Unavailable' } }
    : { data: firstPage, error: null }, 2)).rejects.toThrow('記事をすべて取得できませんでした');
});

it('detects an ignored cursor instead of repeatedly returning the same page', async () => {
  await expect(readAllById(async () => ({ data: [{ id: '001' }, { id: '002' }], error: null }), 2)).rejects.toThrow('pagination_did_not_advance');
});
