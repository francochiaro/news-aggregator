import { fetchNewsletterEmails, processNewsletters, GmailMessage } from '../gmail';
import {
  getDb,
  getArticlesByDateRange,
  getArticlesByIds,
  insertAggregation,
  Aggregation,
} from '../db';
import { backfillArticleFlags } from '../db/backfill';
import { purgeExpired } from '../db/retention';
import { dedupeArticles } from '../ai/dedup';
import { digestArticles } from '../ai/digest';
import { emptyReport, generateReport } from '../ai/report';
import { getAiCallStats } from '../ai/client';
import { ReportV2 } from '../ai/report-types';
import { scrapeArticlesForWindow } from '../scraper';

export interface AggregationProgress {
  step: string;
  progress: number;
  details?: string;
}

export interface AggregationStats {
  emailsFetched: number;
  articlesProcessed: number;
  articlesAfterDedup: number;
  themesDetected: number;
  gmail: string;
  newArticles: number;
  junkFiltered: number;
  scraped: number;
  scrapeFailed: number;
  digested: number;
  aiCalls: number;
  repetitionIssues: number;
  timingsMs: Record<string, number>;
}

export interface AggregationResult {
  aggregation: Aggregation;
  report: ReportV2;
  stats: AggregationStats;
}

export interface AggregationOptions {
  scrapeContent?: boolean;
  /** Skip the Gmail fetch and build the report from articles already stored for the window. */
  skipGmail?: string;
  forceDigest?: boolean;
}

/**
 * The window could not be built: Gmail is unavailable and nothing is stored for those dates.
 */
export class AggregationUnavailableError extends Error {
  readonly status = 401;
}

const AUTH_ERROR = /not authenticated|invalid_grant|invalid_client|unauthori[sz]ed|\b401\b|(access|refresh) token|token (has )?(been )?(expired|revoked)|missing google_client|insufficient permission|login required/i;

function authFailureReason(error: unknown): string | null {
  const message = error instanceof Error ? error.message : String(error);
  if (!AUTH_ERROR.test(message)) return null;
  if (/not authenticated/i.test(message)) return 'not_authenticated';
  if (/invalid_grant|expired|revoked/i.test(message)) return 'token_expired';
  if (/google_client/i.test(message)) return 'oauth_not_configured';
  return 'auth_error';
}

function toDateString(date: Date): string {
  return date.toISOString().split('T')[0];
}

export function weeklyWindow(now = new Date()): { start: Date; end: Date } {
  const start = new Date(now);
  start.setDate(start.getDate() - 7);
  return { start, end: now };
}

/**
 * ingest -> flag junk -> scrape window -> dedupe -> digest -> plan -> write -> store.
 */
export async function runAggregationPipeline(
  startDate: Date,
  endDate: Date,
  onProgress?: (progress: AggregationProgress) => void,
  options: AggregationOptions = {}
): Promise<AggregationResult> {
  const { scrapeContent = true } = options;
  const startStr = toDateString(startDate);
  const endStr = toDateString(endDate);
  const aiCallsAtStart = getAiCallStats().calls;
  const timingsMs: Record<string, number> = {};
  const pipelineStarted = Date.now();

  const report = (step: string, progress: number, details?: string) => {
    console.log(`[Pipeline] ${step} (${progress}%) ${details || ''}`);
    onProgress?.({ step, progress, details });
  };
  const timed = async <T>(stage: string, fn: () => Promise<T> | T): Promise<T> => {
    const started = Date.now();
    try {
      return await fn();
    } finally {
      timingsMs[stage] = Date.now() - started;
      console.log(`[Pipeline] stage ${stage} took ${timingsMs[stage]}ms`);
    }
  };

  await timed('retention', () => purgeExpired(getDb()));

  report('Fetching emails', 5, `Window ${startStr} to ${endStr}`);
  let emails: GmailMessage[] = [];
  let gmail = 'ok';
  if (options.skipGmail) {
    gmail = `skipped:${options.skipGmail}`;
  } else {
    try {
      emails = await timed('gmail', () => fetchNewsletterEmails(startDate, endDate));
    } catch (error) {
      const reason = authFailureReason(error);
      if (!reason) throw error;
      gmail = `skipped:${reason}`;
      console.warn(`[Pipeline] Gmail unavailable (${reason}), using articles already stored for the window`);
    }
  }
  report('Fetching emails', 10, gmail === 'ok' ? `Found ${emails.length} newsletter emails` : `Gmail ${gmail}`);

  let newArticles = 0;
  if (emails.length > 0) {
    report('Processing newsletters', 15, 'Extracting articles...');
    const parsed = await timed('ingest', () => processNewsletters(emails));
    newArticles = parsed.saved;
    report('Processing newsletters', 20, `Extracted ${parsed.saved} new articles`);
  }
  await timed('flags', () => backfillArticleFlags(getDb()));

  const windowArticles = getArticlesByDateRange(startStr, endStr);
  if (windowArticles.length === 0 && gmail !== 'ok') {
    throw new AggregationUnavailableError(
      `Gmail is not available (${gmail.replace('skipped:', '')}) and no articles are stored for ${startStr} to ${endStr}. Reconnect Gmail and try again.`
    );
  }

  if (scrapeContent) {
    report('Scraping content', 25, 'Fetching article content from source URLs...');
    await timed('scrape', () =>
      scrapeArticlesForWindow(startStr, endStr, {
        onProgress: (done, total) => report('Scraping content', 25 + Math.floor((done / Math.max(total, 1)) * 20), `Scraped ${done}/${total}`),
      })
    );
  }

  const articles = getArticlesByDateRange(startStr, endStr);
  const nonJunk = articles.filter(a => !a.is_junk);
  const junkFiltered = articles.length - nonJunk.length;

  report('De-duplicating', 48, 'Removing duplicates...');
  const dedup = await timed('dedupe', () => dedupeArticles(nonJunk));
  report('De-duplicating', 50, `Removed ${dedup.removed} duplicate articles`);

  report('Digesting articles', 52, `Summarizing ${dedup.kept.length} articles from their content...`);
  const digest = await timed('digest', () =>
    digestArticles(dedup.kept, {
      force: options.forceDigest,
      onProgress: (done, total) => report('Digesting articles', 52 + Math.floor((done / Math.max(total, 1)) * 23), `Batch ${done}/${total}`),
    })
  );

  const keptArticles = getArticlesByIds(dedup.kept.map(a => a.id));
  const scraped = nonJunk.filter(a => a.scrape_status === 'ok' || a.scrape_status === 'inline').length;
  const scrapeFailed = nonJunk.filter(a => a.scrape_status === 'failed').length;
  const counts = { articlesIn: articles.length, junkFiltered, scraped };

  report('Writing report', 78, 'Planning and writing the report...');
  const { report: reportV2, diagnostics } = keptArticles.length > 0
    ? await timed('report', () => generateReport({ articles: keptArticles, duplicatesOf: dedup.duplicatesOf, counts }))
    : { report: emptyReport(counts), diagnostics: { violationsAfter: [] as string[] } };

  report('Saving', 95, 'Saving aggregation...');
  const aggregation = insertAggregation(
    {
      start_date: startStr,
      end_date: endStr,
      summary: reportV2.brief,
      insights: JSON.stringify(reportV2),
    },
    keptArticles.map(a => a.id)
  );

  timingsMs.total = Date.now() - pipelineStarted;
  const stats: AggregationStats = {
    emailsFetched: emails.length,
    articlesProcessed: articles.length,
    articlesAfterDedup: keptArticles.length,
    themesDetected: reportV2.topStories.length,
    gmail,
    newArticles,
    junkFiltered,
    scraped,
    scrapeFailed,
    digested: digest.digested,
    aiCalls: getAiCallStats().calls - aiCallsAtStart,
    repetitionIssues: diagnostics.violationsAfter.length,
    timingsMs,
  };

  report('Complete', 100, 'Aggregation complete!');
  console.log('[Pipeline] stats', JSON.stringify(stats));
  return { aggregation, report: reportV2, stats };
}

/**
 * Run weekly aggregation (last 7 days)
 */
export async function runWeeklyAggregation(
  onProgress?: (progress: AggregationProgress) => void,
  options: AggregationOptions = {}
): Promise<AggregationResult> {
  const { start, end } = weeklyWindow();
  return runAggregationPipeline(start, end, onProgress, options);
}
