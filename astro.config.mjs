import { defineConfig } from 'astro/config';
import { default as react } from '@astrojs/react';
import { default as tailwindcss } from '@tailwindcss/vite';
import { default as rehypeSanitize } from 'rehype-sanitize';
import { unified } from '@astrojs/markdown-remark';
import { resolveSiteUrl } from './src/config.ts';

const vercelHostname = process.env.VERCEL_PROJECT_PRODUCTION_URL || process.env.VERCEL_URL;
const siteUrl = process.env.PUBLIC_SITE_URL?.trim() || (vercelHostname ? 'https://' + vercelHostname : undefined);

export default defineConfig({
  site: resolveSiteUrl(siteUrl, process.env.PUBLIC_CONTENT_MODE === 'live').href,
  output: 'static',
  trailingSlash: 'always',
  integrations: [react()],
  vite: { plugins: [tailwindcss()] },
  markdown: { syntaxHighlight: false, processor: unified({ syntaxHighlight: false, rehypePlugins: [rehypeSanitize] }) },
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
