import { expect, test } from '@playwright/test';
import { VIEWPORTS, collectConsoleErrors, watchGenerationRequests } from './helpers';

test.describe('v2 report', () => {
  test('renders brief, top stories, signals and watch next', async ({ page }) => {
    await page.goto('/');
    const report = page.getByTestId('report-v2');
    await expect(report).toBeVisible();

    await expect(page.locator('#brief p')).not.toBeEmpty();
    expect(await page.getByTestId('top-story').count()).toBeGreaterThan(0);

    const firstStory = page.getByTestId('top-story').first();
    await expect(firstStory.getByRole('heading', { level: 3 })).toBeVisible();
    await expect(firstStory.getByText('Why it matters')).toBeVisible();
    const source = firstStory.getByRole('link').first();
    await expect(source).toHaveAttribute('target', '_blank');
    await expect(source).toHaveAttribute('rel', 'noopener noreferrer');

    expect(await page.getByTestId('signal-area').count()).toBeGreaterThan(0);
    expect(await page.getByTestId('watch-item').count()).toBeGreaterThan(0);
    await expect(page.getByTestId('report-stats')).toBeVisible();
  });

  test('signal source disclosure reveals linked articles', async ({ page }) => {
    await page.goto('/');
    const toggle = page.getByTestId('signal-area').first().getByRole('button', { name: /source/ }).first();
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    const panel = page.locator(`[id="${await toggle.getAttribute('aria-controls')}"]`);
    await expect(panel.getByRole('link').first()).toBeVisible();
  });

  test('desktop rail jumps to a section and tracks it', async ({ page }) => {
    await page.setViewportSize(VIEWPORTS.desktop);
    await page.goto('/');
    const rail = page.getByTestId('section-rail');
    await expect(rail).toBeVisible();
    await expect(page.getByTestId('section-tabs')).toBeHidden();

    const signalsLink = rail.getByRole('link', { name: /Signals/ });
    await signalsLink.click();
    await expect(page).toHaveURL(/#signals$/);
    await expect(page.locator('#signals')).toBeInViewport();
    await expect(signalsLink).toHaveAttribute('aria-current', 'location');

    const watchLink = rail.getByRole('link', { name: /Watch next/ });
    await watchLink.click();
    await expect(page.locator('#watch-next')).toBeInViewport();
    await expect(watchLink).toHaveAttribute('aria-current', 'location');
  });

  test('mobile chip tabs jump to a section', async ({ page }) => {
    await page.setViewportSize(VIEWPORTS.mobile);
    await page.goto('/');
    const tabs = page.getByTestId('section-tabs');
    await expect(tabs).toBeVisible();
    await expect(page.getByTestId('section-rail')).toBeHidden();

    await tabs.getByRole('link', { name: /Top stories/ }).click();
    await expect(page).toHaveURL(/#top-stories$/);
    await expect(page.locator('#top-stories')).toBeInViewport();

    await tabs.getByRole('link', { name: /Watch next/ }).click();
    await expect(page.locator('#watch-next')).toBeInViewport();
  });
});

test.describe('legacy report', () => {
  test('switching to report 45 renders the v1 view and InsightCards expand fully', async ({ page }) => {
    const errors = collectConsoleErrors(page);
    await page.goto('/');
    await expect(page.getByTestId('report-v2')).toBeVisible();

    await page.getByLabel('Choose a report').selectOption('45');
    await expect(page.getByTestId('legacy-report')).toBeVisible();
    await expect(page).toHaveURL(/\?report=45/);
    await expect(page.getByRole('heading', { name: 'Weekly summary' })).toBeVisible();
    expect(await page.locator('[aria-labelledby="weekly-summary-title"] p').count()).toBeGreaterThan(1);

    const trigger = page.getByRole('button', { name: /Industry Impact & Use Cases/ });
    await expect(trigger).toHaveAttribute('aria-expanded', 'false');
    const panel = page.locator(`[id="${await trigger.getAttribute('aria-controls')}"]`);
    await expect(panel).toBeHidden();

    await trigger.click();
    await expect(trigger).toHaveAttribute('aria-expanded', 'true');
    await expect(panel).toBeVisible();

    const clip = panel.locator('xpath=./div');
    await expect
      .poll(() => clip.evaluate((el) => el.scrollHeight - el.clientHeight + el.scrollTop))
      .toBeLessThanOrEqual(1);

    const lastBullet = panel.locator('li').last();
    await expect(lastBullet).toBeVisible();
    await page.evaluate(
      (top) => window.scrollTo(0, top),
      await lastBullet.evaluate((el) => el.getBoundingClientRect().top + window.scrollY - 200),
    );
    await expect(lastBullet).toBeInViewport({ ratio: 1 });
    expect(await clip.evaluate((el) => el.scrollTop)).toBe(0);

    await trigger.click();
    await expect(trigger).toHaveAttribute('aria-expanded', 'false');
    await expect(panel).toBeHidden();
    expect(errors).toEqual([]);
  });

  test('deep link to a legacy report keeps the executive overview open', async ({ page }) => {
    await page.goto('/?report=45');
    const overview = page.getByRole('button', { name: /Executive Overview/ });
    await expect(overview).toHaveAttribute('aria-expanded', 'true');
  });
});

test.describe('generation controls', () => {
  test('custom range picker opens and cancels without generating', async ({ page }) => {
    const generations = watchGenerationRequests(page);
    await page.goto('/');
    await expect(page.getByTestId('report-v2')).toBeVisible();

    const toggle = page.getByRole('button', { name: 'Custom Range' });
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await expect(page.getByRole('heading', { name: 'Custom date range' })).toBeVisible();
    await expect(page.getByLabel('Start date')).toHaveValue(/\d{4}-\d{2}-\d{2}/);
    await expect(page.getByLabel('End date')).toHaveValue(/\d{4}-\d{2}-\d{2}/);

    await page.getByRole('button', { name: 'Cancel' }).click();
    await expect(page.getByRole('heading', { name: 'Custom date range' })).toBeHidden();
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(page.getByRole('button', { name: 'Generate Weekly' })).toBeEnabled();

    await page.waitForTimeout(500);
    expect(generations).toEqual([]);
  });

  test('empty state invites generation when there is no report', async ({ page }) => {
    const generations = watchGenerationRequests(page);
    await page.route('**/api/aggregation/latest*', (route) =>
      route.fulfill({ json: { aggregation: null, articles: [], message: 'No aggregations found.' } }),
    );
    await page.route('**/api/aggregations', (route) => route.fulfill({ json: { aggregations: [] } }));

    await page.goto('/');
    const empty = page.getByTestId('empty-report');
    await expect(empty).toBeVisible();
    await expect(empty.getByRole('heading', { name: 'No report in the last 24 hours' })).toBeVisible();
    await expect(empty.getByRole('button', { name: 'Generate Weekly' })).toBeEnabled();
    await expect(page.getByLabel('Choose a report')).toHaveCount(0);

    await empty.getByRole('button', { name: 'Custom Range' }).click();
    await expect(page.getByRole('heading', { name: 'Custom date range' })).toBeVisible();
    await page.getByRole('button', { name: 'Cancel' }).click();
    expect(generations).toEqual([]);
  });

  test('report switcher hides when only one report exists', async ({ page }) => {
    await page.route('**/api/aggregations', async (route) => {
      const response = await route.fetch();
      const body = await response.json();
      await route.fulfill({ json: { aggregations: body.aggregations.slice(0, 1) } });
    });
    await page.goto('/');
    await expect(page.getByTestId('report-v2')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Generate Weekly' })).toBeVisible();
    await expect(page.getByLabel('Choose a report')).toHaveCount(0);
  });
});

test('OAuth callback result shows a dismissible toast and cleans the URL', async ({ page }) => {
  await page.goto('/?auth=error&message=Access%20denied');
  const toast = page.getByTestId('toast');
  await expect(toast).toContainText('Could not connect Gmail');
  await expect(toast).toContainText('Access denied');
  await expect(page).not.toHaveURL(/auth=/);
  await toast.getByRole('button', { name: 'Dismiss notification' }).click();
  await expect(toast).toBeHidden();

  await page.goto('/?auth=success');
  await expect(page.getByTestId('toast')).toContainText('Gmail connected');
  await expect(page).not.toHaveURL(/auth=/);
});
