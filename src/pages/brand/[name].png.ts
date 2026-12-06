import type { APIRoute, GetStaticPaths, InferGetStaticPropsType } from 'astro';
import { renderIcon } from '../../lib/social-images';

export const prerender = true;

export const getStaticPaths = (() => [48, 180, 512].map((size) => ({
  params: { name: 'icon-' + size }, props: { size },
}))) satisfies GetStaticPaths;

type Props = InferGetStaticPropsType<typeof getStaticPaths>;

export const GET: APIRoute<Props> = async ({ props }) => new Response(
  new Uint8Array(await renderIcon(props.size)),
  { headers: { 'Content-Type': 'image/png' } },
);
