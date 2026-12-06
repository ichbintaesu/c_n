import { pageHref } from '../lib/pagination';
import { collectionStructuredData, serializeJsonLd } from '../lib/seo';

interface Cursor {
  direction: 'forward' | 'backward';
  boundary: number;
}

interface FeedRow {
  index: number;
  node: HTMLElement;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export async function enhanceFeed(main: HTMLElement, onRowsChanged: () => void): Promise<void> {
  const elements = {
    list: main.querySelector<HTMLOListElement>('[data-feed-list]'),
    section: main.querySelector<HTMLElement>('.feed-main'),
    footer: document.querySelector<HTMLElement>('.site-footer'),
  };
  if (!elements.list || !elements.section || !elements.footer) return;
  const list = elements.list;
  const section = elements.section;
  const footer = elements.footer;
  const total = Number(main.dataset.feedTotal);
  const pageSize = Number(main.dataset.feedPageSize);
  const initialStart = Number(main.dataset.feedStart);
  const base = main.dataset.feedBase ?? '';
  const revision = main.dataset.feedRevision ?? '';
  if (!Number.isSafeInteger(total) || total < 1 || !Number.isSafeInteger(pageSize) || pageSize < 1
    || !Number.isSafeInteger(initialStart) || initialStart < 0 || initialStart >= total || !revision) return;
  const rows = new Map<number, HTMLElement>();
  const initialRows = Array.from(list.querySelectorAll<HTMLElement>('.story-row'));
  initialRows.forEach((row, index) => rows.set(initialStart + index, row));
  const pager = main.querySelector<HTMLElement>('.pagination');
  const previousLink = pager?.querySelector<HTMLAnchorElement>('.previous-page');
  const nextLink = pager?.querySelector<HTMLAnchorElement>('.next-page');
  const caption = pager?.querySelector<HTMLElement>('.pagination-caption');
  const jsonLd = document.querySelector<HTMLScriptElement>('script[type="application/ld+json"]');
  const canonicalHref = document.querySelector<HTMLLinkElement>('link[rel="canonical"]')?.href;
  const originalStructuredData = jsonLd?.textContent ?? '';
  const graph: unknown = originalStructuredData ? JSON.parse(originalStructuredData) : null;

  function readCursor(): Cursor | null {
    const params = new URLSearchParams(window.location.hash.slice(1));
    const backwards = params.has('before');
    const value = params.get(backwards ? 'before' : 'start');
    if (value === null || !/^\d+$/.test(value)) return null;
    const boundary = Number(value);
    const articleIndex = backwards ? boundary - 1 : boundary;
    if (!Number.isSafeInteger(boundary) || articleIndex < initialStart
      || articleIndex >= Math.min(initialStart + pageSize, total)) return null;
    return { direction: backwards ? 'backward' : 'forward', boundary };
  }

  const state: { cursor: Cursor; version: number; frame: number; ready: boolean; visibleCount: number; focusHeading: boolean } = {
    cursor: readCursor() ?? { direction: 'forward', boundary: initialStart },
    version: 0,
    frame: 0,
    ready: false,
    visibleCount: 0,
    focusHeading: false,
  };

  function cursorHref(cursor: Cursor): string {
    const index = cursor.direction === 'backward' ? cursor.boundary - 1 : cursor.boundary;
    const href = pageHref(Math.floor(index / pageSize) + 1, base);
    if (cursor.direction === 'forward' && cursor.boundary % pageSize === 0) return href;
    return href + '#' + (cursor.direction === 'backward' ? 'before=' : 'start=') + cursor.boundary;
  }

  function cachedRows(cursor: Cursor): FeedRow[] {
    const result: FeedRow[] = [];
    if (cursor.direction === 'forward') {
      for (let index = cursor.boundary; index < total; index += 1) {
        const node = rows.get(index);
        if (!node) break;
        result.push({ index, node });
      }
    } else {
      for (let index = cursor.boundary - 1; index >= 0; index -= 1) {
        const node = rows.get(index);
        if (!node) break;
        result.unshift({ index, node });
      }
    }
    return result;
  }

  async function loadPage(index: number): Promise<void> {
    const page = Math.floor(index / pageSize) + 1;
    const { queryFeedPage } = await import('../lib/feed-query');
    const html = await queryFeedPage(base, revision, page);
    const documentPage = new DOMParser().parseFromString(html, 'text/html');
    const source = documentPage.querySelector<HTMLElement>('[data-responsive-feed]');
    const sourceRows = Array.from(source?.querySelectorAll<HTMLElement>('[data-feed-list] > .story-row') ?? []);
    const start = (page - 1) * pageSize;
    if (source?.dataset.feedBase !== base || source.dataset.feedRevision !== revision
      || Number(source.dataset.feedStart) !== start || Number(source.dataset.feedTotal) !== total
      || sourceRows.length !== Math.min(pageSize, total - start)
      || sourceRows.some((row) => !row.dataset.articleId)) throw new Error('feed_page_changed');
    sourceRows.forEach((row, offset) => {
      if (!rows.has(start + offset)) rows.set(start + offset, document.importNode(row, true));
    });
  }

  function availableHeight(): number {
    const footerStyle = getComputedStyle(footer);
    const footerHeight = footer.getBoundingClientRect().height
      + (parseFloat(footerStyle.marginTop) || 0) + (parseFloat(footerStyle.marginBottom) || 0);
    const top = list.getBoundingClientRect().top + window.scrollY;
    return Math.max(0, (window.visualViewport?.height ?? window.innerHeight) - top
      - footerHeight - (pager?.getBoundingClientRect().height ?? 0)
      - (parseFloat(getComputedStyle(main).paddingBottom) || 0));
  }

  function measure(entries: FeedRow[]): number[] {
    const measuringList = document.createElement('ol');
    measuringList.className = 'story-list feed-measure';
    measuringList.inert = true;
    measuringList.setAttribute('aria-hidden', 'true');
    measuringList.append(...entries.map(({ node }) => node.cloneNode(true)));
    section.append(measuringList);
    const heights = Array.from(measuringList.children, (node) => node.getBoundingClientRect().height);
    measuringList.remove();
    return heights;
  }

  function selectRows(entries: FeedRow[], cursor: Cursor, height: number, minimum: number): FeedRow[] {
    const heights = measure(entries);
    const orderedHeights = cursor.direction === 'backward' ? heights.toReversed() : heights;
    const fitting = { count: 0, height: 0 };
    for (const rowHeight of orderedHeights) {
      if (fitting.height + rowHeight > height + 0.5) break;
      fitting.count += 1;
      fitting.height += rowHeight;
    }
    const focused = entries.findIndex(({ node }) => node.contains(document.activeElement));
    const focusMinimum = focused < 0 ? 0 : cursor.direction === 'backward' ? entries.length - focused : focused + 1;
    const count = Math.min(entries.length, Math.max(minimum, fitting.count, focusMinimum));
    return cursor.direction === 'backward' ? entries.slice(entries.length - count) : entries.slice(0, count);
  }

  function updateStructuredData(entries: FeedRow[]): void {
    if (!jsonLd || !canonicalHref || !isRecord(graph) || !Array.isArray(graph['@graph'])) return;
    const nodes: unknown[] = graph['@graph'];
    const itemList = collectionStructuredData(entries.map(({ node }) => ({
      id: node.dataset.articleId ?? '',
      title: node.querySelector('h2 a')?.textContent ?? '',
    })), entries[0]?.index ?? initialStart, total, new URL(canonicalHref));
    const updated = serializeJsonLd({
      ...graph,
      '@graph': nodes.map((node) => isRecord(node) && node['@id'] === itemList['@id'] ? itemList : node),
    });
    if (jsonLd.textContent !== updated) jsonLd.textContent = updated;
  }

  function render(entries: FeedRow[], height: number): void {
    const first = entries[0];
    const last = entries.at(-1);
    if (!first || !last) return;
    const active = document.activeElement;
    const focused = active instanceof HTMLElement && list.contains(active) ? active : null;
    const pagerFocused = active === previousLink || active === nextLink;
    const pagerFallback = pagerFocused
      ? (entries.find(({ node }) => !list.contains(node)) ?? last).node.querySelector<HTMLAnchorElement>('h2 a')
      : null;
    const naturalHeight = measure(entries).reduce((sum, value) => sum + value, 0);
    list.replaceChildren(...entries.map(({ node }) => node));
    list.start = first.index + 1;
    main.toggleAttribute('data-feed-fitted', entries.length >= pageSize
      && (first.index > 0 || last.index + 1 < total) && naturalHeight <= height + 0.5);
    if (caption) caption.textContent = (first.index + 1) + '–' + (last.index + 1) + ' / ' + total + ' 件';
    if (previousLink) {
      previousLink.hidden = first.index === 0;
      previousLink.href = first.index > 0 ? cursorHref({ direction: 'backward', boundary: first.index }) : pageHref(1, base);
    }
    if (nextLink) {
      nextLink.hidden = last.index + 1 >= total;
      nextLink.href = last.index + 1 < total ? cursorHref({ direction: 'forward', boundary: last.index + 1 }) : pageHref(Math.floor(first.index / pageSize) + 1, base);
    }
    updateStructuredData(entries);
    onRowsChanged();
    if (focused && list.contains(focused)) focused.focus({ preventScroll: true });
    else if (!state.focusHeading && pagerFocused
      && ((active === previousLink && previousLink?.hidden) || (active === nextLink && nextLink?.hidden))) {
      pagerFallback?.focus({ preventScroll: true });
    }
    state.cursor = { direction: 'forward', boundary: first.index };
    state.visibleCount = entries.length;
    state.ready = true;
    main.dataset.feedReady = 'true';
    if (state.focusHeading) {
      const heading = main.querySelector<HTMLElement>('h1');
      heading?.setAttribute('tabindex', '-1');
      heading?.focus({ preventScroll: true });
      window.scrollTo({ top: 0, behavior: 'instant' });
      state.focusHeading = false;
    }
  }

  async function refresh(): Promise<void> {
    const version = ++state.version;
    const cursor = state.cursor;
    const height = availableHeight();
    const minimum = Math.min(pageSize, cursor.direction === 'forward' ? total - cursor.boundary : cursor.boundary);
    const protectScroll = state.ready && list.getBoundingClientRect().top < -1;
    const minimumVisible = protectScroll ? Math.max(minimum, state.visibleCount) : minimum;
    try {
      while (version === state.version) {
        const candidates = cachedRows(cursor);
        const selected = selectRows(candidates, cursor, height, minimumVisible);
        const nextIndex = cursor.direction === 'forward' ? cursor.boundary + candidates.length : cursor.boundary - candidates.length - 1;
        const canLoadMore = nextIndex >= 0 && nextIndex < total;
        const fitsAll = candidates.length === selected.length
          && measure(candidates).reduce((sum, value) => sum + value, 0) <= height + 0.5;
        if (canLoadMore && (candidates.length < minimumVisible || fitsAll)) {
          await loadPage(nextIndex);
          continue;
        }
        render(selected, height);
        return;
      }
    } catch {
      if (version !== state.version) return;
      if (!state.ready) render(selectRows(cachedRows(cursor), cursor, height, minimum), height);
      else main.removeAttribute('data-feed-fitted');
      main.dataset.feedReady = 'true';
    }
  }

  function scheduleRefresh(): void {
    if (state.frame) window.cancelAnimationFrame(state.frame);
    state.frame = window.requestAnimationFrame(() => {
      state.frame = 0;
      void refresh();
    });
  }

  window.addEventListener('resize', scheduleRefresh);
  window.visualViewport?.addEventListener('resize', scheduleRefresh);
  window.addEventListener('pageshow', scheduleRefresh);
  window.addEventListener('hashchange', () => {
    const cursor = readCursor() ?? (window.location.hash ? null : { direction: 'forward', boundary: initialStart });
    if (!cursor) return;
    state.version += 1;
    state.cursor = cursor;
    state.ready = false;
    state.visibleCount = 0;
    state.focusHeading = true;
    scheduleRefresh();
  });
  await refresh();
}
