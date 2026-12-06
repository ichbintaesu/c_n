import { collectRecent } from './collector.ts';
import { runIngestion } from './pipeline.ts';

async function run() {
  const args = new Set(process.argv.slice(2));
  if (args.has('--help')) {
    process.stdout.write('Commit News daily collector\n--dry-run: discover the previous 24 hours without credentials, database writes, or AI requests\nNormal execution requires SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, and GEMINI_API_KEY. GEMINI_MODEL is optional.\n');
    return;
  }
  if (args.has('--dry-run')) {
    const until = new Date();
    const since = new Date(until.getTime() - 86400000);
    const posts = await collectRecent({ since, until });
    process.stdout.write(JSON.stringify({ mode: 'discovery-only', count: posts.length, from: since.toISOString(), until: until.toISOString() }) + '\n');
    return;
  }
  process.stdout.write(JSON.stringify(await runIngestion()) + '\n');
}

try {
  await run();
} catch (error) {
  const safe = error instanceof Error && /^(backend_not_configured|generation_not_configured|invalid_article_limit|ingestion_lease_failed|ingestion_release_failed|pipeline_failed_check_admin_history)$/.test(error.message)
    ? error.message : 'pipeline_failed';
  process.stderr.write(safe + '\n');
  process.exitCode = 1;
}
