import type { APIRoute, GetStaticPaths, InferGetStaticPropsType } from 'astro';
import { getIndexableSummaries } from '../../lib/articles';
import { sitemapChunks, sitemapEntries, sitemapXml } from '../../lib/seo';

export const getStaticPaths = (async () => sitemapChunks(sitemapEntries(await getIndexableSummaries()))
  .map((entries, index) => ({ params: { page: String(index) }, props: { entries } }))) satisfies GetStaticPaths;

type Props = InferGetStaticPropsType<typeof getStaticPaths>;

export const GET: APIRoute<Props> = ({ props, site }) => new Response(
  sitemapXml(props.entries, new URL('/', site)),
  { headers: { 'Content-Type': 'application/xml; charset=utf-8' } },
);
