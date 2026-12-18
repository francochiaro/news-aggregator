import { expect, test } from '@playwright/test';
import { VIEWPORTS, collectConsoleErrors, horizontalOverflow, watchGenerationRequests } from './helpers';

const PAGES = [
  { path: '/', ready: '[data-testid="report-v2"], [data-testid="legacy-report"], [data-testid="empty-report"]' },
  { path: '/?report=45', ready: '[data-testid="legacy-report"]' },
  { path: '/articles', ready: '[data-testid="article-list"]' },
  { path: '/chat', ready: '[data-testid="chat-suggestion"]' },
  { path: '/settings', ready: '[data-testid="gmail-status"] >> text=/Connected to Gmail|Not connected/' },
];

for (const [name, viewport] of Object.entries(VIEWPORTS)) {
  test.describe(`${name} ${viewport.width}px`, () => {
    test.use({ viewport });

    for (const { path, ready } of PAGES) {
      test(`${path} renders without console errors or horizontal overflow`, async ({ page }) => {
        const errors = collectConsoleErrors(page);
        const generations = watchGenerationRequests(page);

        await page.goto(path);
        await expect(page.locator(ready).first()).toBeVisible();
        await page.waitForLoadState('networkidle');

        expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
        expect(errors).toEqual([]);
        expect(generations).toEqual([]);
      });
    }
  });
}

test('primary navigation marks the active page and uses client links', async ({ page }) => {
  await page.goto('/');
  const nav = page.getByRole('navigation', { name: 'Primary' });
  await expect(nav.getByRole('link', { name: 'Report' })).toHaveAttribute('aria-current', 'page');
  await nav.getByRole('link', { name: 'Articles' }).click();
  await expect(page).toHaveURL(/\/articles$/);
  await expect(nav.getByRole('link', { name: 'Articles' })).toHaveAttribute('aria-current', 'page');
});
