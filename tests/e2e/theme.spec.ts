import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

const key = 'untitled:theme:v1';

async function expectTheme(page: Page, theme: 'light' | 'dark') {
  await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
  await expect(page.locator('html')).toHaveCSS('background-color', theme === 'dark' ? 'rgb(24, 24, 24)' : 'rgb(255, 255, 255)');
  await expect(page.getByRole('button', { name: 'ダークモード', exact: true })).toHaveAttribute('aria-pressed', String(theme === 'dark'));
  await expect(page.locator('meta[name="theme-color"]').first()).toHaveAttribute('content', theme === 'dark' ? '#181818' : '#ffffff');
}

test('follows the system setting from the first frame and reacts to system changes', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.addInitScript(() => {
    requestAnimationFrame(() => {
      document.documentElement.dataset.firstPaintBackground = getComputedStyle(document.documentElement).backgroundColor;
    });
  });
  await page.goto('/');
  await expectTheme(page, 'dark');
  await expect(page.locator('html')).toHaveAttribute('data-first-paint-background', 'rgb(24, 24, 24)');
  expect(await page.evaluate((storageKey) => localStorage.getItem(storageKey), key)).toBeNull();
  await page.emulateMedia({ colorScheme: 'light' });
  await expectTheme(page, 'light');
  expect(await page.evaluate((storageKey) => localStorage.getItem(storageKey), key)).toBeNull();
  expect(errors).toEqual([]);
});

test('remembers explicit choices across pages and reloads without replacing bookmarks', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.addInitScript(() => {
    requestAnimationFrame(() => {
      document.documentElement.dataset.firstPaintBackground = getComputedStyle(document.documentElement).backgroundColor;
    });
  });
  await page.goto('/');
  await page.locator('.story-row [data-bookmark]').first().click();
  const saved = await page.evaluate(() => localStorage.getItem('untitled:saved:v1'));
  await page.getByRole('button', { name: 'ダークモード', exact: true }).click();
  await expectTheme(page, 'dark');
  expect(await page.evaluate((storageKey) => localStorage.getItem(storageKey), key)).toBe('dark');
  await page.locator('.story-content h2 a').first().click();
  await expectTheme(page, 'dark');
  await expect(page.locator('html')).toHaveAttribute('data-first-paint-background', 'rgb(24, 24, 24)');
  await page.reload();
  await expectTheme(page, 'dark');
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.getByRole('button', { name: 'ダークモード', exact: true }).click();
  await expectTheme(page, 'light');
  await page.goto('/search/');
  await expectTheme(page, 'light');
  await expect(page.locator('html')).toHaveAttribute('data-first-paint-background', 'rgb(255, 255, 255)');
  expect(await page.evaluate(() => localStorage.getItem('untitled:saved:v1'))).toBe(saved);
});

test('synchronizes choices between tabs and resumes system preference when cleared', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/');
  const other = await page.context().newPage();
  await other.goto('/');
  await page.getByRole('button', { name: 'ダークモード', exact: true }).click();
  await expectTheme(page, 'light');
  await expectTheme(other, 'light');
  await other.getByRole('button', { name: 'ダークモード', exact: true }).click();
  await expectTheme(page, 'dark');
  await expectTheme(other, 'dark');
  await page.getByRole('button', { name: 'ダークモード', exact: true }).click();
  await expectTheme(page, 'light');
  await other.evaluate((storageKey) => localStorage.removeItem(storageKey), key);
  await expectTheme(page, 'dark');
  await other.close();
});

test('theme controls still work when browser storage is unavailable', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', {
      configurable: true,
      get() { throw new DOMException('Storage is unavailable', 'SecurityError'); },
    });
  });
  await page.goto('/');
  await expectTheme(page, 'dark');
  await page.getByRole('button', { name: 'ダークモード', exact: true }).click();
  await expectTheme(page, 'light');
  await page.reload();
  await expectTheme(page, 'dark');
});

test('uses the system dark palette without JavaScript and hides the inactive control', async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false, colorScheme: 'dark' });
  const page = await context.newPage();
  await page.goto('http://127.0.0.1:4322/');
  await expect(page.locator('html')).toHaveCSS('background-color', 'rgb(24, 24, 24)');
  await expect(page.locator('[data-theme-toggle]')).toBeHidden();
  await expect(page.locator('.story-row')).toHaveCount(10);
  await context.close();
});

test('keeps the theme control and navigation within a 320px header', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.addInitScript(() => {
    localStorage.setItem('untitled:saved:v1', JSON.stringify(Array.from({ length: 120 }, (_, index) => 'article-' + index)));
  });
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'ダークモード', exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});
