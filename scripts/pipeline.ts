import { randomUUID } from 'node:crypto';
import { collectRecent, extractOriginal } from './collector.ts';
import { queryHtml } from './network.ts';
import { createBackend } from './backend.ts';
import { articleIdForOrigin, generateArticle } from './generator.ts';
import type { IngestionSource } from '../src/lib/database.ts';

function allowedError(error: unknown): string {
  const known = /^(source_http_\d{3}|source_timeout|private_destination|unsupported_url|unsupported_content_type|response_too_large|original_content_too_short|article_generation_incomplete|japanese_content_required|article_sections_required|article_paragraphs_required|public_source_reference_not_allowed)$/;
  return error instanceof Error && known.test(error.message) ? error.message : 'article_processing_failed';
}

export async function runIngestion(options: { scheduled?: boolean; maximum?: number; autoPublish?: boolean } = {}) {
  const until = new Date();
  if (!process.env.GEMINI_API_KEY?.trim()) throw new Error('generation_not_configured');
  const db = createBackend();
  const maximum = options.maximum ?? Number(process.env.MAX_ARTICLES_PER_RUN ?? '5');
  if (!Number.isInteger(maximum) || maximum < 1 || maximum > 100) throw new Error('invalid_article_limit');
  const autoPublish = options.autoPublish ?? (process.env.AUTO_PUBLISH !== 'false');
  const signal = AbortSignal.timeout(240000);
  const leaseToken = randomUUID();
  const lease = await db.rpc('acquire_ingestion_lease', { p_token: leaseToken, p_scheduled: options.scheduled ?? false })
    .abortSignal(AbortSignal.timeout(10000));
  if (lease.error) throw new Error('ingestion_lease_failed');
  if (!lease.data) return { status: 'skipped', collected: 0, generated: 0, failed: 0 };
  let runId: string | null = null;
  const counts = { collected: 0, generated: 0, failed: 0 };
  try {
    const stale = await db.from('ingestion_runs').update({ status: 'failed', finished_at: until.toISOString() })
      .eq('status', 'running').lt('started_at', new Date(until.getTime() - 600000).toISOString()).abortSignal(signal);
    if (stale.error) throw new Error('stale_run_update_failed');
    const last = await db.from('ingestion_runs').select('checkpoint_at').not('checkpoint_at', 'is', null)
      .order('started_at', { ascending: false }).limit(1).abortSignal(signal).maybeSingle();
    if (last.error) throw new Error('checkpoint_read_failed');
    const since = last.data?.checkpoint_at ? new Date(last.data.checkpoint_at) : new Date(until.getTime() - 86400000);
    const created = await db.from('ingestion_runs').insert({
      started_at: until.toISOString(),
      finished_at: null,
      status: 'running',
      collected: 0,
      generated: 0,
      failed: 0,
      checkpoint_at: null,
    }).select().abortSignal(signal).single();
    if (created.error) throw new Error('run_creation_failed');
    runId = created.data.id;
    const posts = await collectRecent({ since, until, queryPage: (url) => queryHtml(url, 0, signal) });
    if (posts.length > 0) {
      const existing = await db.from('ingestion_sources').select('origin_url').in('origin_url', posts.map((post) => post.originUrl)).abortSignal(signal);
      if (existing.error) throw new Error('source_deduplication_failed');
      const known = new Set(existing.data.map((source) => source.origin_url));
      const sources: IngestionSource[] = posts.filter((post) => !known.has(post.originUrl)).map((post) => ({
        external_id: post.externalId,
        origin_url: post.originUrl,
        title: post.title,
        published_at: post.publishedAt,
        status: 'pending',
        attempts: 0,
        last_error: null,
        article_id: null,
      }));
      if (sources.length > 0) {
        const inserted = await db.from('ingestion_sources').upsert(sources, { onConflict: 'external_id', ignoreDuplicates: true }).abortSignal(signal);
        if (inserted.error) throw new Error('source_queue_failed');
      }
      counts.collected = sources.length;
    }
    const checkpoint = await db.from('ingestion_runs').update({ checkpoint_at: until.toISOString(), collected: counts.collected }).eq('id', runId).abortSignal(signal);
    if (checkpoint.error) throw new Error('checkpoint_write_failed');
    const queued = await db.from('ingestion_sources').select('*').in('status', ['pending', 'failed']).lt('attempts', 3)
      .order('published_at', { ascending: false }).limit(maximum).abortSignal(signal);
    if (queued.error) throw new Error('source_queue_read_failed');
    for (const source of queued.data) {
      if (signal.aborted || Date.now() - until.getTime() > 225000) break;
      const attempted = await db.from('ingestion_sources').update({ attempts: source.attempts + 1 })
        .eq('external_id', source.external_id).abortSignal(signal);
      if (attempted.error) throw new Error('source_attempt_record_failed');
      try {
        const id = articleIdForOrigin(source.origin_url);
        const existing = await db.from('articles').select('id').eq('id', id).abortSignal(signal).maybeSingle();
        if (existing.error) throw new Error('existing_article_read_failed');
        if (!existing.data) {
          const response = await queryHtml(source.origin_url, 0, signal);
          const original = extractOriginal(response.html);
          const article = await generateArticle(original, signal);
          const inserted = await db.from('articles').upsert({
            id,
            slug: 'story-' + source.external_id,
            title: article.title,
            description: article.description,
            category: article.category,
            tags: article.tags,
            content_markdown: article.content_markdown,
            status: autoPublish ? 'published' : 'draft',
            published_at: autoPublish ? until.toISOString() : null,
            reading_minutes: Math.max(1, Math.ceil(article.content_markdown.length / 550)),
            sort_order: Math.floor(Date.parse(source.published_at) / 1000),
          }, { onConflict: 'id', ignoreDuplicates: true }).abortSignal(signal);
          if (inserted.error) throw new Error('article_save_failed');
          counts.generated += 1;
        }
        const completed = await db.from('ingestion_sources').update({
          status: 'completed',
          article_id: id,
          last_error: null,
        }).eq('external_id', source.external_id).abortSignal(signal);
        if (completed.error) throw new Error('source_completion_failed');
      } catch (error) {
        counts.failed += 1;
        const failed = await db.from('ingestion_sources').update({
          status: 'failed',
          last_error: allowedError(error),
        }).eq('external_id', source.external_id).abortSignal(signal.aborted ? AbortSignal.timeout(5000) : signal);
        if (failed.error) throw new Error('source_failure_record_failed');
        if (signal.aborted) break;
      }
    }
    const status = counts.failed || signal.aborted ? 'partial' : 'completed';
    const finished = await db.from('ingestion_runs').update({
      ...counts,
      status,
      finished_at: new Date().toISOString(),
    }).eq('id', runId).abortSignal(AbortSignal.timeout(10000));
    if (finished.error) throw new Error('run_completion_failed');
    return { status, ...counts };
  } catch {
    if (runId) {
      await db.from('ingestion_runs').update({ ...counts, status: 'failed', finished_at: new Date().toISOString() })
        .eq('id', runId).abortSignal(AbortSignal.timeout(10000));
    }
    throw new Error('pipeline_failed_check_admin_history');
  } finally {
    const released = await db.rpc('release_ingestion_lease', { p_token: leaseToken }).abortSignal(AbortSignal.timeout(10000));
    if (released.error || !released.data) throw new Error('ingestion_release_failed');
  }
}
