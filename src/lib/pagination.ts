interface IdentifiedRow { id: string; }
interface PageResult<T> { data: T[] | null; error: unknown; }

export function pageHref(page: number, base = ''): string {
  return page === 1 ? base + '/' : base + '/page/' + page + '/';
}

export async function readAllById<T extends IdentifiedRow>(
  queryPage: (after: string | null, limit: number) => PromiseLike<PageResult<T>>,
  pageSize = 500,
): Promise<T[]> {
  const rows: T[] = [];
  let after: string | null = null;
  while (true) {
    const { data, error } = await queryPage(after, pageSize);
    if (error || !data) throw new Error('記事をすべて取得できませんでした。再試行してください。');
    if (data.some((row) => after !== null && row.id <= after)) throw new Error('pagination_did_not_advance');
    rows.push(...data);
    if (data.length < pageSize) return rows;
    const last = data.at(-1);
    if (!last) return rows;
    after = last.id;
  }
}
