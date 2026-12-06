const storageKey = 'untitled:saved:v1';
const saved = new Set<string>();
const storage = { readable: true };
const toast = document.getElementById('toast');
const timer = { id: 0 };

function announce(message: string) {
  if (!toast) return;
  window.clearTimeout(timer.id);
  toast.textContent = message;
  toast.classList.add('visible');
  timer.id = window.setTimeout(() => toast.classList.remove('visible'), 2400);
}

function loadSaved() {
  saved.clear();
  storage.readable = true;
  try {
    const value: unknown = JSON.parse(localStorage.getItem(storageKey) ?? '[]');
    if (Array.isArray(value)) {
      for (const item of value) {
        if (typeof item === 'string' && item.length <= 160) saved.add(item);
        else storage.readable = false;
      }
    } else storage.readable = false;
  } catch {
    storage.readable = false;
  }
}

function updateBookmarks() {
  document.querySelectorAll<HTMLButtonElement>('[data-bookmark]').forEach((button) => {
    const active = saved.has(button.dataset.bookmark ?? '');
    button.setAttribute('aria-pressed', String(active));
    button.title = active ? '保存を取り消す' : 'あとで読む';
    const label = button.querySelector('[data-bookmark-label]');
    if (label) label.textContent = active ? '保存しました' : 'あとで読む';
  });
  document.querySelectorAll<HTMLElement>('[data-saved-count]').forEach((node) => {
    node.textContent = String(saved.size);
    node.hidden = saved.size === 0;
  });
  const savedList = document.querySelector<HTMLElement>('[data-saved-list]');
  if (savedList) {
    const rows = savedList.querySelectorAll<HTMLElement>('[data-article-id]');
    const count = { value: 0 };
    rows.forEach((row) => {
      const visible = saved.has(row.dataset.articleId ?? '');
      row.hidden = !visible;
      if (visible) count.value += 1;
    });
    const empty = document.getElementById('saved-empty');
    if (empty) empty.hidden = count.value > 0;
    const caption = document.getElementById('saved-caption');
    if (caption) caption.textContent = storage.readable
      ? count.value + ' 件の記事を保存しています'
      : '既存の保存データを読み込めませんでした。データは変更していません。';
    savedList.dataset.ready = 'true';
  }
}

loadSaved();
updateBookmarks();

document.addEventListener('click', (event) => {
  if (!(event.target instanceof Element)) return;
  const button = event.target.closest<HTMLButtonElement>('[data-bookmark]');
  const id = button?.dataset.bookmark;
  if (!button || !id) return;
  if (!storage.readable) {
    announce('既存の保存データを読み込めないため、変更していません。');
    return;
  }
  const next = new Set(saved);
  const removing = next.has(id);
  if (removing) next.delete(id);
  else next.add(id);
  try {
    localStorage.setItem(storageKey, JSON.stringify([...next]));
  } catch {
    announce('ブラウザーに保存できませんでした。保存の設定をご確認ください。');
    return;
  }
  loadSaved();
  updateBookmarks();
  announce(removing ? '保存を取り消しました' : 'あとで読む記事に保存しました');
});

window.addEventListener('storage', (event) => {
  if (event.key === storageKey) {
    loadSaved();
    updateBookmarks();
  }
});

const searchInput = document.querySelector<HTMLInputElement>('[data-search-input]');
const searchForm = document.querySelector<HTMLFormElement>('[data-search-form]');
const categorySelect = document.querySelector<HTMLSelectElement>('[data-category-select]');

function filterArticles() {
  if (!searchInput) return;
  const query = searchInput.value.normalize('NFKC').toLocaleLowerCase('ja-JP').trim();
  const words = query.split(/\s+/).filter(Boolean);
  const category = categorySelect?.value ?? '';
  const count = { value: 0 };
  document.querySelectorAll<HTMLElement>('[data-search]').forEach((row) => {
    const text = (row.dataset.search ?? '').normalize('NFKC');
    const visible = words.every((word) => text.includes(word)) && (!category || row.dataset.category === category);
    row.hidden = !visible;
    if (visible) count.value += 1;
  });
  const result = document.getElementById('search-count');
  if (result) result.textContent = count.value + ' 件の記事';
  const empty = document.getElementById('search-empty');
  if (empty) empty.hidden = count.value > 0;
  const url = new URL(window.location.href);
  if (searchInput.value.trim()) url.searchParams.set('q', searchInput.value.trim());
  else url.searchParams.delete('q');
  if (category) url.searchParams.set('category', category);
  else url.searchParams.delete('category');
  history.replaceState(null, '', url.pathname + url.search);
}

if (searchInput) {
  const params = new URLSearchParams(window.location.search);
  searchInput.value = params.get('q') ?? '';
  if (categorySelect) categorySelect.value = params.get('category') ?? '';
  searchInput.addEventListener('input', filterArticles);
  categorySelect?.addEventListener('change', filterArticles);
  searchForm?.addEventListener('submit', (event) => {
    event.preventDefault();
    filterArticles();
  });
  document.querySelector('[data-search-clear]')?.addEventListener('click', () => {
    searchInput.value = '';
    filterArticles();
    searchInput.focus();
  });
  filterArticles();
}

document.addEventListener('keydown', (event) => {
  if (event.key !== '/' || event.ctrlKey || event.metaKey || event.altKey) return;
  const target = event.target;
  if (target instanceof HTMLElement && (target.matches('input,textarea,select') || target.isContentEditable)) return;
  event.preventDefault();
  if (searchInput) searchInput.focus();
  else window.location.assign('/search/');
});

async function initializeResponsiveFeed() {
  const feed = document.querySelector<HTMLElement>('[data-responsive-feed]');
  if (!feed) return;
  if (Number(feed.dataset.feedTotal) <= Number(feed.dataset.feedPageSize)) {
    feed.dataset.feedReady = 'true';
    return;
  }
  try {
    const { enhanceFeed } = await import('./responsive-feed');
    await enhanceFeed(feed, updateBookmarks);
  } catch {
    feed.dataset.feedReady = 'true';
  }
}

function initializeStoryGraphs(): void {
  document.querySelectorAll<HTMLElement>('[data-story-graph]').forEach((container) => {
    const list = container.querySelector<HTMLOListElement>('.story-list');
    const graph = container.querySelector<SVGSVGElement>('[data-story-graph-canvas]');
    if (!list || !graph) return;
    const state = { frame: 0, hovered: '', focused: '' };

    const highlight = (): void => {
      const nodes = Array.from(graph.querySelectorAll<SVGCircleElement>('[data-graph-article-id]'));
      const current = nodes.find((node) => node.dataset.graphArticleId === state.focused)
        ?? nodes.find((node) => node.dataset.graphArticleId === state.hovered)
        ?? nodes[0];
      nodes.forEach((node) => {
        node.setAttribute('r', node === current ? '4.5' : '3.5');
        node.setAttribute('fill', node === current ? node.getAttribute('stroke') ?? 'var(--story-graph-main)' : 'var(--surface)');
      });
    };

    const draw = (): void => {
      const bounds = list.getBoundingClientRect();
      const width = Number.parseFloat(getComputedStyle(list).paddingLeft);
      const points = Array.from(list.children).flatMap((row) => {
        if (!(row instanceof HTMLElement) || row.hidden) return [];
        const heading = row.querySelector<HTMLElement>('h2');
        if (!heading) return [];
        const rectangle = heading.getBoundingClientRect();
        if (!rectangle.height) return [];
        const lineHeight = Number.parseFloat(getComputedStyle(heading).lineHeight);
        return [{ id: row.dataset.articleId ?? '', y: rectangle.top - bounds.top + lineHeight / 2 }];
      });
      graph.replaceChildren();
      const first = points[0];
      const last = points.at(-1);
      if (!first || !last) {
        graph.removeAttribute('data-visible');
        return;
      }
      const mainX = Math.round(width * .27);
      const sideX = Math.round(width * .72);
      const branches = [
        { from: 1, first: 2, last: 3, to: 4, color: 'var(--story-graph-blue)' },
        { from: 5, first: 6, last: 7, to: 8, color: 'var(--story-graph-green)' },
      ].filter((branch) => branch.to < points.length);
      const paths = [
        { d: `M ${mainX} ${first.y} V ${last.y}`, color: 'var(--story-graph-main)' },
        ...branches.flatMap((branch) => {
          const start = points[branch.from];
          const beginning = points[branch.first];
          const end = points[branch.last];
          const merge = points[branch.to];
          if (!start || !beginning || !end || !merge) return [];
          const bend = Math.min(22, (beginning.y - start.y) / 3, (merge.y - end.y) / 3);
          return [{
            d: `M ${mainX} ${start.y} C ${mainX} ${start.y + bend} ${sideX} ${beginning.y - bend} ${sideX} ${beginning.y} V ${end.y} C ${sideX} ${end.y + bend} ${mainX} ${merge.y - bend} ${mainX} ${merge.y}`,
            color: branch.color,
          }];
        }),
      ];
      graph.setAttribute('viewBox', `0 0 ${width} ${Math.max(1, bounds.height)}`);
      graph.setAttribute('data-visible', '');
      paths.forEach((item) => {
        const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        path.setAttribute('d', item.d);
        path.setAttribute('fill', 'none');
        path.setAttribute('stroke', item.color);
        path.setAttribute('stroke-width', '1.75');
        path.setAttribute('stroke-linecap', 'round');
        path.setAttribute('opacity', '.8');
        graph.append(path);
      });
      points.forEach((point, index) => {
        const branch = branches.find((item) => index >= item.first && index <= item.last);
        const circle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
        circle.setAttribute('cx', String(branch ? sideX : mainX));
        circle.setAttribute('cy', String(point.y));
        circle.setAttribute('stroke', branch?.color ?? 'var(--story-graph-main)');
        circle.setAttribute('stroke-width', '1.75');
        circle.dataset.graphArticleId = point.id;
        graph.append(circle);
      });
      highlight();
    };

    const schedule = (): void => {
      if (state.frame) return;
      state.frame = window.requestAnimationFrame(() => {
        state.frame = 0;
        draw();
      });
    };

    new ResizeObserver(schedule).observe(list);
    new MutationObserver(schedule).observe(list, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden'] });
    list.addEventListener('pointerover', (event) => {
      if (!(event.target instanceof Element)) return;
      state.hovered = event.target.closest<HTMLElement>('.story-row')?.dataset.articleId ?? '';
      highlight();
    });
    list.addEventListener('pointerleave', () => { state.hovered = ''; highlight(); });
    list.addEventListener('focusin', (event) => {
      if (!(event.target instanceof Element)) return;
      state.focused = event.target.closest<HTMLElement>('.story-row')?.dataset.articleId ?? '';
      highlight();
    });
    list.addEventListener('focusout', (event) => {
      state.focused = event.relatedTarget instanceof Element
        ? event.relatedTarget.closest<HTMLElement>('.story-row')?.dataset.articleId ?? ''
        : '';
      highlight();
    });
    schedule();
  });
}

initializeStoryGraphs();
void initializeResponsiveFeed();
