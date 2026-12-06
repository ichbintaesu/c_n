import { z } from 'zod';

export const categorySchema = z.enum(['ai', 'development', 'opensource', 'design', 'product', 'culture']);

export const adminArticleSchema = z.object({
  id: z.string(),
  slug: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'URLには英小文字、数字、ハイフンを使用してください。').max(120),
  title: z.string().trim().min(1, 'タイトルを入力してください。').max(160),
  description: z.string().trim().min(1, '概要を入力してください。').max(320),
  category: categorySchema,
  tags: z.array(z.string().trim().min(1).max(40)).max(10),
  content_markdown: z.string().trim().min(1, '本文を入力してください。').max(60000),
  status: z.enum(['draft', 'published', 'archived']),
  published_at: z.string().nullable(),
  updated_at: z.string(),
  reading_minutes: z.number().int().min(1).max(60),
  sort_order: z.number().int(),
});
