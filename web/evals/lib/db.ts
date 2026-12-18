import path from 'path';
import type Database from 'better-sqlite3';

export interface ArticleRow {
  id: number;
  title: string;
  summary: string;
  content: string | null;
  source_url: string;
  final_url: string | null;
  newsletter_date: string;
  newsletter: string | null;
  is_junk: number;
  scrape_status: string | null;
  ai_summary: string | null;
  ai_meta: string | null;
  ai_model: string | null;
}

export interface AggregationRow {
  id: number;
  start_date: string;
  end_date: string;
  summary: string;
  insights: string | null;
  created_at: string;
}

let cached: Database.Database | null = null;

export async function openDb(): Promise<Database.Database> {
  if (cached) return cached;
  const dbPath = process.env.DATABASE_PATH;
  if (!dbPath) {
    throw new Error('DATABASE_PATH is not set. Point it at a copy of the newsletter DB, never the live web/data/ file.');
  }
  const resolved = path.resolve(dbPath);
  if (resolved.split(path.sep).join('/').includes('/web/data/')) {
    throw new Error(`Refusing to open ${resolved}: evals must run against a copy, not the app's live web/data/ DB.`);
  }
  // Evals read historical windows (e.g. aggregation 45), so the app's retention purge on getDb() must never run here.
  process.env.RETENTION_HOURS = '0';
  // getDb() runs the idempotent column migrations so the new article fields exist on older copies.
  const { getDb } = await import('@/lib/db/schema');
  cached = getDb();
  cached.pragma('query_only = ON');
  return cached;
}

export async function getArticles(ids: number[]): Promise<Map<number, ArticleRow>> {
  const db = await openDb();
  const stmt = db.prepare('SELECT * FROM articles WHERE id = ?');
  const out = new Map<number, ArticleRow>();
  for (const id of ids) {
    const row = stmt.get(id) as ArticleRow | undefined;
    if (row) out.set(id, row);
  }
  return out;
}

export function inferNewsletter(url: string | null): string | null {
  if (!url) return null;
  if (url.includes('tldrnewsletter.com') || url.includes('tldr.tech')) return 'tldr';
  if (url.includes('substack.com') || url.includes('notboring.co')) return 'notboring';
  if (url.includes('6pages.com')) return '6pages';
  if (url.includes('deeplearning.ai')) return 'thebatch';
  return null;
}
