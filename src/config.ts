export const site = {
  name: 'Commit News',
  editorialName: 'Commit News編集部',
  description: '開発、AI、オープンソースの技術ニュースを日本語で紹介します。',
  language: 'ja',
  pageSize: 10,
  commentsEnabled: false,
};

export const categories = [
  { id: 'ai', label: 'AI・機械学習', description: '生成AI、LLM、機械学習の開発と活用に関する技術ニュースを日本語で紹介します。' },
  { id: 'development', label: '開発', description: 'プログラミング言語、Web開発、データベース、開発ツールのニュースを日本語で紹介します。' },
  { id: 'opensource', label: 'オープンソース', description: 'オープンソースのソフトウェア、ライブラリ、プロジェクトの開発と運営を紹介します。' },
  { id: 'design', label: 'デザイン', description: 'UI、UX、アクセシビリティなど、ソフトウェアの使いやすさを考える記事を紹介します。' },
  { id: 'product', label: 'プロダクト', description: 'プロダクトの開発、改善、運営に関するニュースや考え方を日本語で紹介します。' },
  { id: 'culture', label: '読みもの', description: 'エンジニアの働き方、技術と社会、ものづくりについて、背景まで読める記事を紹介します。' },
];

export function isPublicSiteUrl(url: URL): boolean {
  const hostname = url.hostname;
  const labels = hostname.split('.');
  return url.protocol === 'https:'
    && url.port === ''
    && hostname.length <= 253
    && labels.length > 1
    && labels.every((label) => /^[a-z\d](?:[a-z\d-]{0,61}[a-z\d])?$/.test(label))
    && !/^[\d.]+$/.test(hostname)
    && !/(^|\.)(localhost|local|internal|test|invalid|example)$/.test(hostname)
    && !/(^|\.)example\.(com|org|net)$/.test(hostname);
}

export function resolveSiteUrl(value: string | undefined, live = false): URL {
  if (!value?.trim()) {
    if (live) throw new Error('PUBLIC_SITE_URL is required for a live build.');
    return new URL('http://localhost:4321/');
  }
  try {
    const url = new URL(value.trim());
    if (!['http:', 'https:'].includes(url.protocol)
      || url.username || url.password || url.pathname !== '/' || url.search || url.hash
      || (live && !isPublicSiteUrl(url))) throw new Error();
    return url;
  } catch {
    throw new Error('PUBLIC_SITE_URL must be a site origin without credentials, a path, query, or fragment. Live builds require a public HTTPS domain.');
  }
}
