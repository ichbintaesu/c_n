import { timingSafeEqual } from 'node:crypto';
import type { APIRoute } from 'astro';
import { runIngestion } from '../../../../scripts/pipeline';

export const GET: APIRoute = async ({ request }) => {
  const headers = { 'Cache-Control': 'no-store' };
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret || import.meta.env.PUBLIC_CONTENT_MODE !== 'live') {
    return Response.json({ error: 'ingestion_not_configured' }, { status: 503, headers });
  }
  const expected = Buffer.from('Bearer ' + secret);
  const actual = Buffer.from(request.headers.get('authorization') ?? '');
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) {
    return Response.json({ error: 'unauthorized' }, { status: 401, headers });
  }
  try {
    const result = await runIngestion({ scheduled: true, maximum: 5, autoPublish: true });
    return Response.json(result, { headers });
  } catch {
    return Response.json({ error: 'ingestion_failed' }, { status: 500, headers });
  }
};
