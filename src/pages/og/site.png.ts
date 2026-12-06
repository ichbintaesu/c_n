import type { APIRoute } from 'astro';
import { renderSocialImage } from '../../lib/social-images';
import { site } from '../../config';

export const prerender = true;

export const GET: APIRoute = () => new Response(
  new Uint8Array(renderSocialImage('開発、AI、オープンソースの技術ニュース', site.name)),
  { headers: { 'Content-Type': 'image/png' } },
);
