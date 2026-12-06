import { describe, expect, it } from 'vitest';
import { collectRecent, extractOriginal, normalizeOrigin, parseListing } from '../scripts/collector.ts';
import { isPublicAddress, validateUrl } from '../scripts/network.ts';
import { articleIdForOrigin, generatedArticleSchema, validateGeneratedContent } from '../scripts/generator.ts';

function row(id: number, time: string, origin = 'https://example.com/article-' + id, title = 'A technical announcement') {
  return '<div class="topic_row" data-topic-state-id="' + id + '"><a class="topic-title-link" href="' + origin + '"><h2>' + title + '</h2></a><time datetime="' + time + '"></time></div>';
}

describe('daily discovery', () => {
  it('traverses beyond the first twenty posts and stops at the previous successful checkpoint', async () => {
    const page1 = Array.from({ length: 20 }, (_, index) => row(100 + index, '2026-12-02T11:00:00+09:00')).join('');
    const page2 = row(90, '2026-12-02T07:00:00+09:00') + row(89, '2026-12-01T12:00:00+09:00');
    const requested: string[] = [];
    const result = await collectRecent({
      since: new Date('2026-12-01T12:10:00+09:00'),
      until: new Date('2026-12-02T12:10:00+09:00'),
      queryPage: async (url) => { requested.push(url); return { html: requested.length === 1 ? page1 : page2, url }; },
    });
    expect(result).toHaveLength(21);
    expect(result.some((article) => article.externalId === '89')).toBe(false);
    expect(requested).toEqual(['https://news.hada.io/newest', 'https://news.hada.io/newest?page=2']);
  });

  it('deduplicates identical originals, excludes community-only posts, and respects the run start time', async () => {
    const html = row(1, '2026-12-02T11:00:00+09:00', 'https://example.com/post?utm_source=one')
      + row(2, '2026-12-02T10:00:00+09:00', 'https://example.com/post?utm_source=two')
      + row(3, '2026-12-02T09:00:00+09:00', 'https://example.com/show', 'Show GN: My app')
      + row(4, '2026-12-02T13:00:00+09:00')
      + row(5, '2026-12-01T11:00:00+09:00');
    const result = await collectRecent({
      since: new Date('2026-12-01T12:10:00+09:00'),
      until: new Date('2026-12-02T12:10:00+09:00'),
      queryPage: async (url) => ({ html, url }),
    });
    expect(result.map((article) => article.externalId)).toEqual(['1']);
    expect(result[0]?.originUrl).toBe('https://example.com/post');
  });

  it('does not silently advance past an incomplete history or a changed listing format', async () => {
    await expect(collectRecent({
      since: new Date('2026-12-01T12:10:00+09:00'),
      until: new Date('2026-12-02T12:10:00+09:00'),
      maxPages: 1,
      queryPage: async (url) => ({ html: row(1, '2026-12-02T11:00:00+09:00'), url }),
    })).rejects.toThrow('collection_window_not_fully_covered');
    expect(parseListing('<html>Unavailable</html>').oldest).toBeNull();
  });

  it('uses original article content and strips scripts and navigation', () => {
    const html = '<html><head><meta property="og:title" content="Original announcement"></head><body><nav>Ignore this navigation</nav><main><h1>Original announcement</h1><p>' + 'A verifiable technical detail. '.repeat(40) + '</p><script>malicious()</script></main></body></html>';
    const article = extractOriginal(html);
    expect(article.title).toBe('Original announcement');
    expect(article.text).not.toContain('malicious');
    expect(article.text).not.toContain('Ignore this navigation');
    expect(() => extractOriginal('<p>Paywall</p>')).toThrow('original_content_too_short');
  });
});

describe('network and identity boundaries', () => {
  it.each(['https://localhost/private', 'https://127.0.0.1/', 'https://10.0.0.1/', 'https://169.254.169.254/latest/meta-data/', 'https://[::1]/', 'https://[::ffff:127.0.0.1]/', 'https://service.internal/', 'http://example.com/', 'https://user:password@example.com/', 'https://example.com:8443/'])('rejects unsafe outbound destination %s', (url) => {
    expect(() => validateUrl(url)).toThrow();
  });
  it.each(['127.0.0.1', '192.168.2.1', '172.16.0.1', '169.254.169.254', '100.64.1.2', '::1', 'fc00::1', 'fe80::1', '::ffff:10.0.0.1'])('rejects non-public DNS result %s', (address) => {
    expect(isPublicAddress(address)).toBe(false);
  });
  it('produces a stable article identity across tracking variants without exposing the origin', () => {
    const a = normalizeOrigin('https://example.com/post?utm_source=news#section');
    const b = normalizeOrigin('https://example.com/post');
    expect(a).toBe(b);
    if (!a || !b) throw new Error('Expected normalized URLs');
    expect(articleIdForOrigin(a)).toBe(articleIdForOrigin(b));
    expect(articleIdForOrigin(a)).toMatch(/^[a-f0-9]{8}-[a-f0-9]{4}-8[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/);
    expect(normalizeOrigin('https://example.com/?access_token=do-not-copy')).toBeNull();
    expect(normalizeOrigin('https://news.hada.io/topic?id=1')).toBeNull();
  });
});

describe('article publishing contract', () => {
  const prose = '技術の変更点を確かめ、実際の利用環境と条件を整理します。'.repeat(20);
  const base = {
    title: '新しい開発ツールを確かめるための視点',
    description: '機能の違いを比較し、導入する前に確認したい前提と使い方を整理します。',
    category: 'development',
    tags: ['開発'],
    content_markdown: prose + '\n\n## 仕組みを理解する\n\n' + prose + '\n\n## 条件を確かめる\n\n' + prose,
  };
  it('accepts substantial Japanese prose with sections', () => {
    expect(validateGeneratedContent(generatedArticleSchema.parse(base)).content_markdown.length).toBeGreaterThan(1000);
  });
  it('rejects a bullet-only article and public source links', () => {
    expect(() => validateGeneratedContent(generatedArticleSchema.parse({ ...base, content_markdown: '## 要点\n\n- ' + prose.repeat(3) + '\n\n## まとめ\n\n- 要点です。' }))).toThrow('article_paragraphs_required');
    expect(() => validateGeneratedContent(generatedArticleSchema.parse({ ...base, content_markdown: base.content_markdown + '\n\nhttps://example.com/original' }))).toThrow('public_source_reference_not_allowed');
  });
});
