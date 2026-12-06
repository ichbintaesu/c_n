import { expect, test } from '@playwright/test';
import { default as AxeBuilder } from '@axe-core/playwright';

for (const dark of [false, true]) {
test((dark ? 'dark' : 'light') + ' public pages and editor meet automated accessibility checks', async ({ page }) => {
  await page.emulateMedia({ colorScheme: dark ? 'dark' : 'light' });
  for (const path of ['/', '/articles/ai-code-review/', '/search/', '/saved/', '/admin/']) {
    await page.goto(path);
    if (path === '/admin/') await page.locator('.admin-list-item').first().click();
    const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
    expect(result.violations.map((violation) => ({
      id: violation.id,
      impact: violation.impact,
      nodes: violation.nodes.map((node) => ({ target: node.target, summary: node.failureSummary })),
    })), 'Accessibility violations on ' + path).toEqual([]);
  }
});
}

