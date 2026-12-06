import { defineConfig } from 'astro/config';
import { default as react } from '@astrojs/react';
import { default as vercel } from '@astrojs/vercel';
import { default as tailwindcss } from '@tailwindcss/vite';
import { default as rehypeSanitize } from 'rehype-sanitize';
import { unified } from '@astrojs/markdown-remark';
import { resolveSiteUrl } from './src/config.ts';

const vercelHostname = process.env.VERCEL_PROJECT_PRODUCTION_URL || process.env.VERCEL_URL;
const siteUrl = process.env.PUBLIC_SITE_URL?.trim() || (vercelHostname ? 'https://' + vercelHostname : undefined);

export default defineConfig({
  site: resolveSiteUrl(siteUrl, process.env.PUBLIC_CONTENT_MODE === 'live').href,
  output: 'server',
  adapter: vercel({
    maxDuration: 300,
    includeFiles: ['assets/fonts/NotoSansJP-Regular.ttf', 'assets/fonts/NotoSansJP-SemiBold.ttf'],
  }),
  trailingSlash: 'always',
  integrations: [react()],
  vite: { plugins: [tailwindcss()] },
  markdown: { syntaxHighlight: false, processor: unified({ rehypePlugins: [rehypeSanitize] }) },
  security: {
    csp: {
      scriptDirective: { resources: ["'self'"] },
      styleDirective: { resources: ["'self'"] },
      directives: [
        "default-src 'self'",
        "connect-src 'self' https://*.supabase.co",
        "img-src 'self' data:",
        "font-src 'self'",
        "object-src 'none'",
        "base-uri 'self'",
        "form-action 'self'",
      ],
    },
  },
  devToolbar: { enabled: false },
});
