import { getCollection, type CollectionEntry } from 'astro:content';
import { categories, resolveSiteUrl } from '../config';
import type { ArticleSummary } from './types';

export async function getArticles() {
  const all = await getCollection('articles', ({ data }) => data.status === 'published');
  const hasRealContent = all.some((article) => !article.data.sample);
  const live = import.meta.env.PUBLIC_CONTENT_MODE === 'live' || hasRealContent;
  const articles = live ? all.filter((article) => !article.data.sample) : all;
  return articles.sort((a, b) => b.data.order - a.data.order || b.data.publishedAt.getTime() - a.data.publishedAt.getTime());
}

export async function getSummaries(): Promise<ArticleSummary[]> {
  return (await getArticles()).map(toSummary);
}

export function toSummary({ id, data }: CollectionEntry<'articles'>): ArticleSummary {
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
