import { getCollection, type CollectionEntry } from 'astro:content';
import { createClient } from '@supabase/supabase-js';
import { categories, resolveSiteUrl } from '../config';
import { readAllById } from './pagination';
import type { Database } from './database';
import type { AdminArticle, ArticleSummary } from './types';

type Article = Pick<CollectionEntry<'articles'>, 'id' | 'data' | 'body'>;

function publicBackend() {
  const url: string = import.meta.env.PUBLIC_SUPABASE_URL ?? '';
  const key: string = import.meta.env.PUBLIC_SUPABASE_ANON_KEY ?? '';
  if (!url || !key) throw new Error('public_backend_not_configured');
  return createClient<Database>(url, key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
}

function fromRow(row: Omit<AdminArticle, 'content_markdown'> & { content_markdown?: string }): Article {
  if (!row.published_at) throw new Error('published_article_missing_date');
  return {
    id: row.slug,
    ...(row.content_markdown !== undefined ? { body: row.content_markdown } : {}),
    data: {
      title: row.title,
      description: row.description,
      category: row.category,
      tags: row.tags,
      publishedAt: new Date(row.published_at),
      modifiedAt: new Date(row.updated_at),
      readingMinutes: row.reading_minutes,
      order: row.sort_order,
      status: 'published',
      sample: false,
    },
  };
}

function compareArticles(a: Article, b: Article): number {
  return b.data.order - a.data.order || b.data.publishedAt.getTime() - a.data.publishedAt.getTime() || b.id.localeCompare(a.id);
}

export async function getArticles() {
  const all = await getCollection('articles', ({ data }) => data.status === 'published');
  const hasRealContent = all.some((article) => !article.data.sample);
  const live = import.meta.env.PUBLIC_CONTENT_MODE === 'live' || hasRealContent;
  const articles = live ? all.filter((article) => !article.data.sample) : all;
  return articles.sort(compareArticles);
}

export async function getSummaries(): Promise<ArticleSummary[]> {
  if (import.meta.env.PUBLIC_CONTENT_MODE === 'live') {
    const db = publicBackend();
    const rows = await readAllById((after, limit) => {
      const query = db.from('articles')
        .select('id,slug,title,description,category,tags,published_at,updated_at,reading_minutes,sort_order,status')
        .eq('status', 'published').order('id').limit(limit);
      return after ? query.gt('id', after) : query;
    });
    return rows.map(fromRow).sort(compareArticles).map(toSummary);
  }
  return (await getArticles()).map(toSummary);
}

export async function getArticleById(id: string): Promise<Article | undefined> {
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id) || id.length > 120) return undefined;
  if (import.meta.env.PUBLIC_CONTENT_MODE === 'live') {
    const result = await publicBackend().from('articles').select('*').eq('slug', id).eq('status', 'published').maybeSingle();
    if (result.error) throw new Error('article_read_failed');
    return result.data ? fromRow(result.data) : undefined;
  }
  return (await getArticles()).find((article) => article.id === id);
}

export function toSummary({ id, data }: Pick<Article, 'id' | 'data'>): ArticleSummary {
  return {
    id,
    title: data.title,
    description: data.description,
    category: data.category,
    tags: data.tags,
    publishedAt: data.publishedAt.toISOString(),
    modifiedAt: new Date(Math.max(data.publishedAt.getTime(), data.modifiedAt?.getTime() ?? 0)).toISOString(),
    readingMinutes: data.readingMinutes,
    order: data.order,
    sample: data.sample,
  };
}

export async function getIndexableSummaries(): Promise<ArticleSummary[]> {
  if (import.meta.env.PUBLIC_CONTENT_MODE !== 'live') return [];
  resolveSiteUrl(import.meta.env.SITE, true);
  return (await getSummaries()).filter((article) => !article.sample);
}

export function categoryLabel(id: string): string {
  return categories.find((category) => category.id === id)?.label ?? id;
}

export function formatDate(value: string | Date): string {
  return new Intl.DateTimeFormat('ja-JP', {
    timeZone: 'Asia/Tokyo',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(value));
}
