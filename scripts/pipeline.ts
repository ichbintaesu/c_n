import { collectRecent, extractOriginal } from './collector.ts';
import { queryHtml } from './network.ts';
import { createBackend } from './backend.ts';
import { articleIdForOrigin, generateArticle } from './generator.ts';
import type { IngestionSource } from '../src/lib/database.ts';

function allowedError(error: unknown): string {
  const known = /^(source_http_\d{3}|source_timeout|private_destination|unsupported_url|unsupported_content_type|response_too_large|original_content_too_short|article_generation_incomplete|japanese_content_required|article_sections_required|article_paragraphs_required|public_source_reference_not_allowed)$/;
  return error instanceof Error && known.test(error.message) ? error.message : 'article_processing_failed';
}

async function run() {
  const until = new Date();
  const args = new Set(process.argv.slice(2));
  if (args.has('--help')) {
    process.stdout.write('Commit News daily collector\n--dry-run: discover the previous 24 hours without credentials, database writes, or AI requests\nNormal execution requires SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, OPENAI_API_KEY, and OPENAI_MODEL.\n');
    return;
  }
  if (args.has('--dry-run')) {
    const posts = await collectRecent({ since: new Date(until.getTime() - 86400000), until });
    process.stdout.write(JSON.stringify({ mode: 'discovery-only', count: posts.length, from: new Date(until.getTime() - 86400000).toISOString(), until: until.toISOString() }) + '\n');
    return;
  }
  if (!process.env.OPENAI_API_KEY || !process.env.OPENAI_MODEL) throw new Error('generation_not_configured');
  const db = createBackend();
  const maximum = Number(process.env.MAX_ARTICLES_PER_RUN ?? '50');
  if (!Number.isInteger(maximum) || maximum < 1 || maximum > 100) throw new Error('invalid_article_limit');
  const autoPublish = process.env.AUTO_PUBLISH !== 'false';
  const last = await db.from('ingestion_runs').select('checkpoint_at').not('checkpoint_at', 'is', null).order('started_at', { ascending: false }).limit(1).maybeSingle();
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
  }).select().single();
  if (created.error) throw new Error('run_creation_failed');
  const runId = created.data.id;
  const counts = { collected: 0, generated: 0, failed: 0 };
  try {
    const posts = await collectRecent({ since, until });
    if (posts.length > 0) {
      const existing = await db.from('ingestion_sources').select('origin_url').in('origin_url', posts.map((post) => post.originUrl));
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
        const inserted = await db.from('ingestion_sources').upsert(sources, { onConflict: 'external_id', ignoreDuplicates: true });
        if (inserted.error) throw new Error('source_queue_failed');
      }
      counts.collected = sources.length;
    }
    const checkpoint = await db.from('ingestion_runs').update({ checkpoint_at: until.toISOString(), collected: counts.collected }).eq('id', runId);
    if (checkpoint.error) throw new Error('checkpoint_write_failed');
    const queued = await db.from('ingestion_sources').select('*').in('status', ['pending', 'failed']).lt('attempts', 3).order('published_at').limit(maximum);
    if (queued.error) throw new Error('source_queue_read_failed');
    for (const source of queued.data) {
      try {
        const id = articleIdForOrigin(source.origin_url);
        const existing = await db.from('articles').select('id').eq('id', id).maybeSingle();
        if (existing.error) throw new Error('existing_article_read_failed');
        if (!existing.data) {
          const response = await queryHtml(source.origin_url);
          const original = extractOriginal(response.html);
          const article = await generateArticle(original);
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
          }, { onConflict: 'id', ignoreDuplicates: true });
          if (inserted.error) throw new Error('article_save_failed');
          counts.generated += 1;
        }
        const completed = await db.from('ingestion_sources').update({
          status: 'completed',
          article_id: id,
          last_error: null,
          attempts: source.attempts + 1,
        }).eq('external_id', source.external_id);
        if (completed.error) throw new Error('source_completion_failed');
      } catch (error) {
        counts.failed += 1;
        const failed = await db.from('ingestion_sources').update({
          status: 'failed',
          attempts: source.attempts + 1,
          last_error: allowedError(error),
        }).eq('external_id', source.external_id);
        if (failed.error) throw new Error('source_failure_record_failed');
      }
    }
    const finished = await db.from('ingestion_runs').update({
      ...counts,
      status: counts.failed ? 'partial' : 'completed',
      finished_at: new Date().toISOString(),
    }).eq('id', runId);
    if (finished.error) throw new Error('run_completion_failed');
    process.stdout.write(JSON.stringify({ status: counts.failed ? 'partial' : 'completed', ...counts }) + '\n');
  } catch {
    await db.from('ingestion_runs').update({ ...counts, status: 'failed', finished_at: new Date().toISOString() }).eq('id', runId);
    throw new Error('pipeline_failed_check_admin_history');
  }
}

try {
  await run();
} catch (error) {
  const safe = error instanceof Error && /^(backend_not_configured|generation_not_configured|invalid_article_limit|checkpoint_read_failed|run_creation_failed|pipeline_failed_check_admin_history|listing_format_changed|collection_window_not_fully_covered|source_http_\d{3})$/.test(error.message)
    ? error.message : 'pipeline_failed';
  process.stderr.write(safe + '\n');
  process.exitCode = 1;
}
