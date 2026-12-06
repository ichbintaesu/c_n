import type { APIRoute, GetStaticPaths, InferGetStaticPropsType } from 'astro';
import { categoryLabel, getSummaries } from '../../../lib/articles';
import { renderSocialImage } from '../../../lib/social-images';

export const getStaticPaths = (async () => (await getSummaries())
  .map((article) => ({ params: { id: article.id }, props: { title: article.title, label: categoryLabel(article.category) } }))) satisfies GetStaticPaths;

type Props = InferGetStaticPropsType<typeof getStaticPaths>;

export const GET: APIRoute<Props> = ({ props }) => new Response(
  new Uint8Array(renderSocialImage(props.title, props.label)),
  { headers: { 'Content-Type': 'image/png' } },
);
