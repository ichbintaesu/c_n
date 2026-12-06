import { mkdir, readdir, rename, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { stringify } from 'yaml';
import { z } from 'zod';
import { createBackend } from './backend.ts';
import { adminArticleSchema } from '../src/lib/validation.ts';
import { readAllById } from '../src/lib/pagination.ts';

async function exportContent() {
  const db = createBackend();
  const rows = await readAllById((after, limit) => {
    const query = db.from('articles').select('*').eq('status', 'published').order('id').limit(limit);
    return after ? query.gt('id', after) : query;
  });
  const articles = z.array(adminArticleSchema).parse(rows);
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const staging = resolve('.data', 'content-stage-' + stamp);
  const destination = resolve('src/content/articles/generated');
  await mkdir(staging, { recursive: true });
  for (const article of articles) {
    if (!article.published_at) throw new Error('published_article_missing_date');
    const metadata = {
      title: article.title,
      description: article.description,
      category: article.category,
      tags: article.tags,
      publishedAt: article.published_at,
      modifiedAt: article.updated_at,
      readingMinutes: article.reading_minutes,
      order: article.sort_order,
      status: 'published',
      sample: false,
    };
    await writeFile(resolve(staging, article.slug + '.md'), '---\n' + stringify(metadata) + '---\n\n' + article.content_markdown + '\n', 'utf8');
  }
  const parent = dirname(destination);
  const existing = await readdir(parent);
  if (existing.includes('generated')) {
    const backups = resolve('.data/content-backups');
    await mkdir(backups, { recursive: true });
    await rename(destination, resolve(backups, stamp));
  }
  await rename(staging, destination);
  process.stdout.write(JSON.stringify({ exported: articles.length }) + '\n');
}

try {
  await exportContent();
} catch {
  process.stderr.write('content_export_failed\n');
  process.exitCode = 1;
}
