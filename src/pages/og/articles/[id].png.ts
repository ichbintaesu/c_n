import type { APIRoute } from 'astro';
import { categoryLabel, getArticleById } from '../../../lib/articles';
import { renderSocialImage } from '../../../lib/social-images';

export const GET: APIRoute = async ({ params }) => {
  const article = await getArticleById(params.id ?? '');
  if (!article) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(renderSocialImage(article.data.title, categoryLabel(article.data.category))), {
    headers: { 'Content-Type': 'image/png', 'Cache-Control': 'no-cache' },
  });
};
