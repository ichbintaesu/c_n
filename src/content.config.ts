import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'zod';

const articles = defineCollection({
  loader: glob({
    pattern: '**/*.md',
    base: './src/content/articles',
    generateId: ({ entry }) => entry.split('/').at(-1)?.replace(/\.md$/, '') ?? entry,
  }),
  schema: z.object({
    title: z.string().min(1),
    description: z.string().min(1),
    category: z.enum(['ai', 'development', 'opensource', 'design', 'product', 'culture']),
    tags: z.array(z.string()).default([]),
    publishedAt: z.coerce.date(),
    modifiedAt: z.coerce.date().optional(),
    readingMinutes: z.number().int().positive(),
    order: z.number().default(0),
    status: z.enum(['draft', 'published', 'archived']).default('published'),
    sample: z.boolean().default(false),
  }),
});

export const collections = { articles };
