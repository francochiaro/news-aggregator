import type Database from 'better-sqlite3';
import { isJunkCandidate, JUNK_RULES_VERSION } from '../parsers/junk';
import { newsletterFromUrl } from '../parsers/newsletters';

const META_KEY = 'article_flags_version';

interface FlagRow {
  id: number;
  title: string;
  summary: string;
  source_url: string;
  reading_time: string | null;
  newsletter_date: string;
  newsletter: string | null;
  is_junk: number | null;
}

function ensureMetaTable(db: Database.Database): void {
  db.exec('CREATE TABLE IF NOT EXISTS app_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)');
}

/**
 * Fill `newsletter` and recompute `is_junk` for every article. Idempotent: it runs once per
 * junk-rules version (or when forced) and only writes rows whose flags change.
 */
export function backfillArticleFlags(db: Database.Database, options: { force?: boolean } = {}): { scanned: number; updated: number } {
  ensureMetaTable(db);
  const current = db.prepare('SELECT value FROM app_meta WHERE key = ?').get(META_KEY) as { value: string } | undefined;
  if (!options.force && current?.value === String(JUNK_RULES_VERSION)) {
    return { scanned: 0, updated: 0 };
  }

  const started = Date.now();
  const rows = db.prepare(`
    SELECT id, title, summary, source_url, reading_time, newsletter_date, newsletter, is_junk
    FROM articles ORDER BY id
  `).all() as FlagRow[];

  const update = db.prepare('UPDATE articles SET newsletter = ?, is_junk = ? WHERE id = ?');
  let updated = 0;
  let previous: { date: string; newsletter: string | null } = { date: '', newsletter: null };

  const run = db.transaction(() => {
    for (const row of rows) {
      let newsletter = row.newsletter ?? newsletterFromUrl(row.source_url);
      if (!newsletter && previous.date === row.newsletter_date) {
        newsletter = previous.newsletter;
      }
      previous = { date: row.newsletter_date, newsletter };

      const isJunk = isJunkCandidate({
        title: row.title,
        url: row.source_url || null,
        summary: row.summary,
        newsletter: newsletter ?? undefined,
        readingTime: row.reading_time,
      }) ? 1 : 0;

      if (newsletter !== row.newsletter || isJunk !== row.is_junk) {
        update.run(newsletter, isJunk, row.id);
        updated++;
      }
    }
    db.prepare('INSERT INTO app_meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
      .run(META_KEY, String(JUNK_RULES_VERSION));
  });
  run();

  console.log(`[Backfill] article flags v${JUNK_RULES_VERSION}: scanned ${rows.length}, updated ${updated} in ${Date.now() - started}ms`);
  return { scanned: rows.length, updated };
}
