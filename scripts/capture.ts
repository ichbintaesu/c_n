import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from '@playwright/test';

const output = new URL('../qa/', import.meta.url);
const baseUrl = process.argv[2] ?? 'http://127.0.0.1:4322';
await mkdir(output, { recursive: true });
const browser = await chromium.launch(process.platform === 'darwin'
  ? { executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' }
  : {});
const errors: string[] = [];

async function capture(width: number, height: number, label: string, colorScheme: 'light' | 'dark' = 'light') {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1, colorScheme });
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
  await page.goto(baseUrl + '/', { waitUntil: 'networkidle' });
  await page.screenshot({ path: new URL(label + '.png', output).pathname });
  await page.locator('.story-content h2 a').first().click();
  await page.waitForLoadState('networkidle');
  await page.screenshot({ path: new URL('article-' + label + '.png', output).pathname });
  if (label === 'desktop') {
    await page.locator('.comments-closed').scrollIntoViewIfNeeded();
    await page.screenshot({ path: new URL('article-bottom.png', output).pathname });
    await page.goto(baseUrl + '/articles/type-safe-boundaries/', { waitUntil: 'networkidle' });
    if (await page.locator('.prose pre code').count() !== 1) throw new Error('The article code example is missing.');
  }
  await page.goto(baseUrl + '/admin/', { waitUntil: 'networkidle' });
  await page.locator('.admin-list-item').first().click();
  await page.screenshot({ path: new URL('admin-' + label + '.png', output).pathname });
  await page.close();
}

await capture(1440, 1000, 'desktop');
await capture(390, 740, 'mobile');
await capture(1440, 1000, 'dark-desktop', 'dark');
await capture(390, 740, 'dark-mobile', 'dark');
await writeFile(new URL('browser-errors.json', output), JSON.stringify({ errors }, null, 2) + '\n');
await browser.close();
if (errors.length) throw new Error('Browser errors were found during capture.');
process.stdout.write('Captured desktop, mobile, article, and administrator screenshots in qa/.\n');
