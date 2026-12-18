import type { Page, Request } from '@playwright/test';

export const VIEWPORTS = {
  mobile: { width: 390, height: 844 },
  desktop: { width: 1440, height: 900 },
} as const;

export function collectConsoleErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(String(error)));
  return errors;
}

/** Records any request that would start an AI generation; tests must never trigger one. */
export function watchGenerationRequests(page: Page): string[] {
  const hits: string[] = [];
  page.on('request', (request: Request) => {
    const url = new URL(request.url());
    if (request.method() === 'POST' && (url.pathname.startsWith('/api/aggregation/') || url.pathname === '/api/chat')) {
      hits.push(`${request.method()} ${url.pathname}`);
    }
  });
  return hits;
}

export async function horizontalOverflow(page: Page): Promise<number> {
  return page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
}
