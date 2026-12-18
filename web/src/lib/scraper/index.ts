import { getDb, updateArticleScrape, Article } from '../db';
import { canonicalizeUrl, decodeTrackingUrl, needsNetworkResolution } from '../parsers/canonicalize';
import { extractMainContent } from './extract';

export { extractMainContent } from './extract';

export type ScrapeOutcome = 'ok' | 'failed' | 'skipped';

export interface ScrapedArticle {
  url: string;
  finalUrl: string;
  title?: string;
  content: string;
  excerpt?: string;
  status: ScrapeOutcome;
  error?: string;
}

export interface WindowScrapeSummary {
  candidates: number;
  fetched: number;
  ok: number;
  failed: number;
  skipped: number;
  errors: Record<string, number>;
  durationMs: number;
}

const USER_AGENT =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const FETCH_TIMEOUT_MS = 20_000;
const MAX_HTML_BYTES = 10_000_000;
const MAX_CONTENT_CHARS = 20_000;
const MIN_CONTENT_CHARS = 400;

const UNSCRAPABLE_HOSTS: RegExp[] = [
  /^(www\.|mobile\.)?(twitter|x)\.com$/,
  /^(www\.|m\.)?youtube\.com$/,
  /^youtu\.be$/,
  /^(www\.)?instagram\.com$/,
  /^(www\.)?tiktok\.com$/,
  /^(www\.)?facebook\.com$/,
];

const BLOCKED_PATTERNS = /just a moment\.\.\.|attention required|access denied|are you a robot|verify you are (a )?human|captcha|request blocked|pardon our interruption|unusual traffic|403 forbidden|enable cookies to continue/i;
const JS_SHELL_PATTERNS = /(enable|requires?|need to (turn on|enable)) javascript|javascript is (disabled|required)|please enable js/i;
const CONSENT_PATTERNS = /(we use cookies|cookie (settings|preferences|policy)|manage (your )?consent|accept all cookies|your privacy choices)/i;
const PAYWALL_PATTERNS = /(subscribe (now )?to (continue|keep) reading|to continue reading|subscribers? only|already a subscriber|this (article|story|content) is (only )?(available|reserved|for) (to )?(paid )?(subscribers|members)|sign in to (continue|read)|create a free account to (continue|read)|log in to (continue|read)|unlock this (article|story))/i;

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.toLowerCase();
  } catch {
    return '';
  }
}

function isUnscrapableHost(url: string): boolean {
  const host = hostOf(url);
  return UNSCRAPABLE_HOSTS.some(pattern => pattern.test(host));
}

function sniffCharset(contentType: string | null, bytes: Uint8Array): string {
  const fromHeader = contentType?.match(/charset=["']?([\w-]+)/i)?.[1];
  if (fromHeader) return fromHeader.toLowerCase();
  const head = new TextDecoder('latin1').decode(bytes.subarray(0, 4096));
  const fromMeta =
    head.match(/<meta[^>]+charset=["']?([\w-]+)/i)?.[1] ??
    head.match(/<meta[^>]+content=["'][^"']*charset=([\w-]+)/i)?.[1];
  return (fromMeta ?? 'utf-8').toLowerCase();
}

function decodeBody(bytes: Uint8Array, charset: string): string {
  try {
    return new TextDecoder(charset).decode(bytes);
  } catch {
    return new TextDecoder('utf-8').decode(bytes);
  }
}

function clientSideRedirect(html: string, baseUrl: string): string | null {
  if (html.length > 20_000) return null;
  const target =
    html.match(/<meta[^>]+http-equiv=["']?refresh["']?[^>]+content=["'][^"']*url=([^"'>\s]+)/i)?.[1] ??
    html.match(/(?:window\.)?location(?:\.href)?\s*=\s*["']([^"']+)["']/i)?.[1] ??
    html.match(/location\.replace\(\s*["']([^"']+)["']\s*\)/i)?.[1];
  if (!target) return null;
  try {
    return new URL(target.replace(/&amp;/g, '&'), baseUrl).href;
  } catch {
    return null;
  }
}

function truncateAtParagraph(text: string, maxChars: number): string {
  if (text.length <= maxChars) return text;
  const slice = text.slice(0, maxChars);
  const lastBreak = slice.lastIndexOf('\n\n');
  return (lastBreak > maxChars * 0.7 ? slice.slice(0, lastBreak) : slice).trim();
}

/**
 * Classify extracted text that should not be stored as article content. Returns an error code or null.
 */
export function assessExtractedText(text: string, title: string | undefined, html: string): string | null {
  const probe = `${title ?? ''}\n${text.slice(0, 3000)}`;
  if (text.length < 2000 && BLOCKED_PATTERNS.test(probe)) return 'blocked';
  if (text.length < 2500 && PAYWALL_PATTERNS.test(probe)) return 'paywall';
  if (text.length < MIN_CONTENT_CHARS) {
    if (JS_SHELL_PATTERNS.test(probe) || /<div id=["'](root|__next|app)["'][^>]*>\s*<\/div>/i.test(html)) return 'js_shell';
    if (CONSENT_PATTERNS.test(probe)) return 'consent';
    return 'too_short';
  }
  if (text.length < 1500 && CONSENT_PATTERNS.test(text.slice(0, 600))) return 'consent';
  return null;
}

async function fetchPage(url: string): Promise<{ response: Response; finalUrl: string }> {
  const response = await fetch(url, {
    redirect: 'follow',
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    headers: {
      'User-Agent': USER_AGENT,
      Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      'Accept-Language': 'en-US,en;q=0.9',
    },
  });
  return { response, finalUrl: response.url || url };
}

/**
 * Resolve a tracking URL to its destination: offline decode first, then follow redirects.
 */
export async function resolveTrackingUrl(trackingUrl: string): Promise<string> {
  const decoded = decodeTrackingUrl(trackingUrl);
  if (!needsNetworkResolution(decoded)) return decoded;
  try {
    const { response, finalUrl } = await fetchPage(decoded);
    await response.body?.cancel();
    return finalUrl;
  } catch {
    return decoded;
  }
}

/**
 * Fetch and extract the main text of an article. Never throws; failures come back with
 * status 'failed' or 'skipped' and an error code instead of junk content.
 */
export async function scrapeArticle(url: string): Promise<ScrapedArticle> {
  const decoded = decodeTrackingUrl(url);
  const result = (status: ScrapeOutcome, finalUrl: string, error?: string): ScrapedArticle => ({
    url,
    finalUrl,
    content: '',
    status,
    error,
  });

  if (!/^https?:\/\//i.test(decoded)) return result('skipped', decoded, 'not_http');
  if (isUnscrapableHost(decoded)) return result('skipped', decoded, `unsupported_host:${hostOf(decoded)}`);

  try {
    let { response, finalUrl } = await fetchPage(decoded);

    if (!response.ok) {
      await response.body?.cancel();
      return result('failed', finalUrl, `http_${response.status}`);
    }
    if (isUnscrapableHost(finalUrl)) {
      await response.body?.cancel();
      return result('skipped', finalUrl, `unsupported_host:${hostOf(finalUrl)}`);
    }

    const declaredLength = Number(response.headers.get('content-length') ?? 0);
    if (declaredLength > MAX_HTML_BYTES) {
      await response.body?.cancel();
      return result('failed', finalUrl, 'too_large');
    }

    const contentType = response.headers.get('content-type');
    const mime = (contentType ?? '').split(';')[0].trim().toLowerCase();
    if (mime && mime !== 'text/html' && mime !== 'application/xhtml+xml') {
      await response.body?.cancel();
      return result('skipped', finalUrl, `non_html:${mime}`);
    }

    let bytes = new Uint8Array(await response.arrayBuffer());
    let html = decodeBody(bytes, sniffCharset(contentType, bytes));

    const redirect = clientSideRedirect(html, finalUrl);
    if (redirect && redirect !== finalUrl) {
      ({ response, finalUrl } = await fetchPage(redirect));
      if (!response.ok) {
        await response.body?.cancel();
        return result('failed', finalUrl, `http_${response.status}`);
      }
      bytes = new Uint8Array(await response.arrayBuffer());
      html = decodeBody(bytes, sniffCharset(response.headers.get('content-type'), bytes));
    }

    if (bytes.length > MAX_HTML_BYTES) return result('failed', finalUrl, 'too_large');

    const extracted = extractMainContent(html, finalUrl);
    if (!extracted) return result('failed', finalUrl, 'no_content');

    const problem = assessExtractedText(extracted.text, extracted.title, html);
    if (problem) return { ...result('failed', finalUrl, problem), title: extracted.title };

    return {
      url,
      finalUrl,
      title: extracted.title,
      content: truncateAtParagraph(extracted.text, MAX_CONTENT_CHARS),
      status: 'ok',
    };
  } catch (error) {
    const name = error instanceof Error ? error.name : '';
    const code = name === 'TimeoutError' || name === 'AbortError' ? 'timeout' : 'network';
    return result('failed', decoded, code);
  }
}

/**
 * Batch scrape multiple articles with rate limiting
 */
export async function scrapeArticles(
  urls: string[],
  options: { delayMs?: number; maxConcurrent?: number } = {}
): Promise<ScrapedArticle[]> {
  const { delayMs = 1000, maxConcurrent = 3 } = options;
  const results: ScrapedArticle[] = [];

  for (let i = 0; i < urls.length; i += maxConcurrent) {
    const batch = urls.slice(i, i + maxConcurrent);
    results.push(...(await Promise.all(batch.map(url => scrapeArticle(url)))));
    if (i + maxConcurrent < urls.length) {
      await new Promise(resolve => setTimeout(resolve, delayMs));
    }
  }

  return results;
}

interface ScrapeJob {
  url: string;
  host: string;
  articleIds: number[];
}

function buildJobs(articles: Article[]): ScrapeJob[] {
  const jobs = new Map<string, ScrapeJob>();
  for (const article of articles) {
    const decoded = decodeTrackingUrl(article.source_url);
    const key = needsNetworkResolution(decoded) ? article.source_url : canonicalizeUrl(decoded);
    const existing = jobs.get(key);
    if (existing) {
      existing.articleIds.push(article.id);
    } else {
      jobs.set(key, { url: article.source_url, host: hostOf(decoded), articleIds: [article.id] });
    }
  }
  return [...jobs.values()];
}

/**
 * Scrape every non-junk article in the window that has no terminal scrape_status yet.
 * Runs `concurrency` fetches at once with at most one in flight per host and a short per-host gap.
 */
export async function scrapeArticlesForWindow(
  startDate: string,
  endDate: string,
  options: {
    concurrency?: number;
    perHostDelayMs?: number;
    onProgress?: (done: number, total: number) => void;
  } = {}
): Promise<WindowScrapeSummary> {
  const { concurrency = 12, perHostDelayMs = 750, onProgress } = options;
  const started = Date.now();

  const articles = getDb().prepare(`
    SELECT * FROM articles
    WHERE newsletter_date >= ? AND newsletter_date <= ?
      AND COALESCE(is_junk, 0) = 0
      AND scrape_status IS NULL
      AND source_url <> ''
  `).all(startDate, endDate) as Article[];

  const queue = buildJobs(articles);
  const summary: WindowScrapeSummary = {
    candidates: articles.length,
    fetched: queue.length,
    ok: 0,
    failed: 0,
    skipped: 0,
    errors: {},
    durationMs: 0,
  };

  const inFlightHosts = new Set<string>();
  const nextAllowedAt = new Map<string, number>();
  let done = 0;
  const total = queue.length;

  const takeJob = (): ScrapeJob | null | 'wait' => {
    if (queue.length === 0) return null;
    const now = Date.now();
    const index = queue.findIndex(job =>
      !inFlightHosts.has(job.host) && (nextAllowedAt.get(job.host) ?? 0) <= now
    );
    if (index === -1) return 'wait';
    return queue.splice(index, 1)[0];
  };

  const worker = async () => {
    for (;;) {
      const job = takeJob();
      if (job === null) return;
      if (job === 'wait') {
        await new Promise(resolve => setTimeout(resolve, 100));
        continue;
      }

      inFlightHosts.add(job.host);
      const scraped = await scrapeArticle(job.url);
      inFlightHosts.delete(job.host);
      nextAllowedAt.set(job.host, Date.now() + perHostDelayMs);

      for (const articleId of job.articleIds) {
        updateArticleScrape(articleId, {
          status: scraped.status,
          error: scraped.error ?? null,
          content: scraped.status === 'ok' ? scraped.content : null,
          finalUrl: scraped.finalUrl !== job.url ? scraped.finalUrl : null,
        });
      }

      summary[scraped.status] += job.articleIds.length;
      if (scraped.error) {
        const code = scraped.error.split(':')[0];
        summary.errors[code] = (summary.errors[code] ?? 0) + job.articleIds.length;
      }
      done++;
      onProgress?.(done, total);
    }
  };

  await Promise.all(Array.from({ length: Math.max(1, concurrency) }, worker));
  summary.durationMs = Date.now() - started;
  console.log(`[Scraper] window ${startDate}..${endDate}: ${summary.ok} ok, ${summary.failed} failed, ${summary.skipped} skipped (${summary.fetched} fetches) in ${summary.durationMs}ms`, summary.errors);
  return summary;
}
