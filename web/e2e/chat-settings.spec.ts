import { expect, test } from '@playwright/test';
import { watchGenerationRequests } from './helpers';

test('chat: suggested question fills the input without sending', async ({ page }) => {
  const sent = watchGenerationRequests(page);
  await page.goto('/chat');
  const suggestion = page.getByTestId('chat-suggestion').first();
  const text = (await suggestion.textContent())?.trim() ?? '';
  await suggestion.click();

  const input = page.getByLabel('Message');
  await expect(input).toHaveValue(text);
  await expect(input).toBeFocused();
  await expect(page.getByRole('button', { name: 'Send' })).toBeEnabled();

  await page.waitForTimeout(300);
  expect(sent).toEqual([]);
});

test('settings: Gmail status and retention note render', async ({ page }) => {
  await page.goto('/settings');
  await expect(page.getByTestId('gmail-status')).toContainText(/Connected to Gmail|Not connected/);
  await expect(page.getByTestId('retention-note')).toContainText('deleted from this Mac after 24 hours');
});
