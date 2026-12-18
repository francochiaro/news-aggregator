import { expect, test, type Page } from '@playwright/test';
import { watchGenerationRequests } from './helpers';

async function latestReportTotal(page: Page): Promise<{ id: number; total: number }> {
  const list = await (await page.request.get('/api/aggregations')).json();
  const id = list.aggregations[0].id as number;
  const page1 = await (await page.request.get(`/api/articles?aggregationId=${id}&limit=1&lean=1`)).json();
  return { id, total: page1.total as number };
}

test.describe('articles', () => {
  test('defaults to the current report, paged by 50', async ({ page }) => {
    const { total } = await latestReportTotal(page);
    await page.goto('/articles');
    await expect(page.getByRole('button', { name: 'Current report' })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('article-count')).toHaveText(`Showing ${Math.min(50, total)} of ${total}`);
    expect(await page.getByTestId('article-row').count()).toBe(Math.min(50, total));
    await expect(page.getByRole('heading', { level: 2 }).first()).toHaveCSS('position', 'sticky');
  });

  test('load more appends the next page', async ({ page }) => {
    const { total } = await latestReportTotal(page);
    test.skip(total <= 50, 'needs more than one page of articles');
    await page.goto('/articles');
    await expect(page.getByTestId('article-row')).toHaveCount(50);
    const firstTitle = await page.getByTestId('article-row').first().getByRole('heading').textContent();

    await page.getByRole('button', { name: /Load \d+ more/ }).click();
    const expected = Math.min(100, total);
    await expect(page.getByTestId('article-row')).toHaveCount(expected);
    await expect(page.getByTestId('article-count')).toHaveText(`Showing ${expected} of ${total}`);
    await expect(page.getByTestId('article-row').first().getByRole('heading')).toHaveText(firstTitle ?? '');
  });

  test('search narrows the list', async ({ page }) => {
    const { id, total } = await latestReportTotal(page);
    const expected = (await (await page.request.get(`/api/articles?aggregationId=${id}&q=gemini&limit=1`)).json()).total;
    expect(expected).toBeGreaterThan(0);
    expect(expected).toBeLessThan(total);

    await page.goto('/articles');
    await expect(page.getByTestId('article-row').first()).toBeVisible();
    await page.getByLabel('Search articles').fill('gemini');
    await expect(page.getByTestId('article-count')).toHaveText(`Showing ${expected} of ${expected}`);
    const rows = await page.getByTestId('article-row').allTextContents();
    expect(rows.length).toBe(expected);
    for (const text of rows) expect(text.toLowerCase()).toContain('gemini');

    await page.getByLabel('Search articles').fill('zzzz-no-such-article');
    await expect(page.getByRole('heading', { name: 'No matching articles' })).toBeVisible();
    await page.getByRole('button', { name: 'Clear filters' }).click();
    await expect(page.getByTestId('article-count')).toHaveText(`Showing ${Math.min(50, total)} of ${total}`);
  });

  test('newsletter filter limits results to one newsletter', async ({ page }) => {
    await page.goto('/articles');
    await page.getByRole('button', { name: 'Last 24 hours' }).click();
    await expect(page.getByRole('button', { name: 'Last 24 hours' })).toHaveAttribute('aria-pressed', 'true');

    const filters = page.getByRole('group', { name: 'Filter by newsletter' });
    const notBoring = filters.getByRole('button', { name: /Not Boring/ });
    await expect(notBoring).toBeVisible();
    const facetCount = Number((await notBoring.locator('span').textContent())?.replace(/,/g, ''));

    await notBoring.click();
    await expect(notBoring).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('article-count')).toHaveText(
      `Showing ${Math.min(50, facetCount).toLocaleString('en-US')} of ${facetCount.toLocaleString('en-US')}`,
    );
    const metas = await page.getByTestId('article-row').locator('p.truncate').allTextContents();
    expect(metas.length).toBeGreaterThan(0);
    for (const meta of metas) expect(meta).toContain('Not Boring');

    await filters.getByRole('button', { name: 'All newsletters' }).click();
    await expect(notBoring).toHaveAttribute('aria-pressed', 'false');
  });

  test('feedback buttons post to /api/feedback and reflect the saved state', async ({ page }) => {
    const generations = watchGenerationRequests(page);
    await page.goto('/articles');
    const row = page.getByTestId('article-row').nth(1);
    const up = row.getByTestId('feedback-up');
    const down = row.getByTestId('feedback-down');
    await expect(up).toBeVisible();

    const [upRequest] = await Promise.all([
      page.waitForRequest((r) => r.url().endsWith('/api/feedback') && r.method() === 'POST'),
      up.click(),
    ]);
    const { articleId, isRelevant } = upRequest.postDataJSON();
    expect(isRelevant).toBe(true);
    expect(typeof articleId).toBe('number');
    expect((await upRequest.response())?.status()).toBe(200);
    await expect(up).toHaveAttribute('aria-pressed', 'true');
    await expect(down).toHaveAttribute('aria-pressed', 'false');

    const [downRequest] = await Promise.all([
      page.waitForRequest((r) => r.url().endsWith('/api/feedback') && r.method() === 'POST'),
      down.click(),
    ]);
    expect(downRequest.postDataJSON()).toEqual({ articleId, isRelevant: false });
    await expect(down).toHaveAttribute('aria-pressed', 'true');
    await expect(up).toHaveAttribute('aria-pressed', 'false');

    const saved = await (await page.request.get(`/api/feedback?articleId=${articleId}`)).json();
    expect(saved).toEqual({ feedback: { isRelevant: false } });

    await page.reload();
    await expect(page.getByTestId('article-row').nth(1).getByTestId('feedback-down')).toHaveAttribute('aria-pressed', 'true');
    expect(generations).toEqual([]);
  });
});
