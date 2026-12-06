export type CategoryId = 'ai' | 'development' | 'opensource' | 'design' | 'product' | 'culture';
export type ArticleStatus = 'draft' | 'published' | 'archived';

export interface ArticleSummary {
  id: string;
  title: string;
  description: string;
  category: CategoryId;
  tags: string[];
  publishedAt: string;
  modifiedAt: string;
  readingMinutes: number;
  order: number;
  sample: boolean;
}

export type AdminArticle = {
  id: string;
  slug: string;
  title: string;
  description: string;
  category: CategoryId;
  tags: string[];
  content_markdown: string;
  status: ArticleStatus;
  published_at: string | null;
  updated_at: string;
  reading_minutes: number;
  sort_order: number;
};
