import type Database from 'better-sqlite3';

export interface PurgeResult {
  enabled: boolean;
  hours: number;
  articles: number;
  aggregations: number;
  dependents: number;
  vacuumed: boolean;
}

const VACUUM_THRESHOLD = 500;
const PURGE_INTERVAL_MS = 60 * 60 * 1000;
const TIMER_KEY = Symbol.for('news-aggregator.retention-timer');

export function retentionHours(): number {
  const raw = process.env.RETENTION_HOURS;
  if (raw === undefined || raw.trim() === '') return 24;
  const value = Number(raw);
  return Number.isFinite(value) ? value : 24;
}

function tableExists(db: Database.Database, name: string): boolean {
  return !!db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(name);
}

/**
 * Delete every article and aggregation ingested/created more than `hours` ago, plus everything
 * that hangs off them. `created_at` is ingestion time (SQLite UTC), not the newsletter date.
 * hours <= 0 disables purging.
 */
export function purgeExpired(db: Database.Database, hours: number = retentionHours()): PurgeResult {
  const result: PurgeResult = { enabled: hours > 0, hours, articles: 0, aggregations: 0, dependents: 0, vacuumed: false };
  if (!result.enabled) return result;

  const cutoff = `-${hours} hours`;
  const hasTopicPreferences = tableExists(db, 'topic_preferences');

  db.transaction(() => {
    db.exec('CREATE TEMP TABLE IF NOT EXISTS expired_articles (id INTEGER PRIMARY KEY)');
    db.exec('CREATE TEMP TABLE IF NOT EXISTS expired_aggregations (id INTEGER PRIMARY KEY)');
    db.exec('DELETE FROM expired_articles');
    db.exec('DELETE FROM expired_aggregations');
    db.prepare("INSERT INTO expired_articles SELECT id FROM articles WHERE datetime(created_at) < datetime('now', ?)").run(cutoff);
    db.prepare("INSERT INTO expired_aggregations SELECT id FROM aggregations WHERE datetime(created_at) < datetime('now', ?)").run(cutoff);

    let dependents = 0;
    dependents += db.prepare(`
      DELETE FROM aggregation_articles
      WHERE article_id IN (SELECT id FROM expired_articles)
         OR aggregation_id IN (SELECT id FROM expired_aggregations)
    `).run().changes;
    dependents += db.prepare('DELETE FROM article_topics WHERE article_id IN (SELECT id FROM expired_articles)').run().changes;
    dependents += db.prepare('DELETE FROM user_feedback WHERE article_id IN (SELECT id FROM expired_articles)').run().changes;

    result.articles = db.prepare('DELETE FROM articles WHERE id IN (SELECT id FROM expired_articles)').run().changes;
    result.aggregations = db.prepare('DELETE FROM aggregations WHERE id IN (SELECT id FROM expired_aggregations)').run().changes;

    if (result.articles > 0) {
      dependents += db.prepare('DELETE FROM topics WHERE id NOT IN (SELECT DISTINCT topic_id FROM article_topics)').run().changes;
    }
    if (hasTopicPreferences) {
      dependents += db.prepare('DELETE FROM topic_preferences WHERE topic_id NOT IN (SELECT id FROM topics)').run().changes;
    }
    result.dependents = dependents;

    db.exec('DELETE FROM expired_articles');
    db.exec('DELETE FROM expired_aggregations');
  })();

  const deleted = result.articles + result.aggregations + result.dependents;
  if (deleted > 0) {
    db.pragma('wal_checkpoint(TRUNCATE)');
    if (deleted > VACUUM_THRESHOLD) {
      db.exec('VACUUM');
      db.pragma('wal_checkpoint(TRUNCATE)');
      result.vacuumed = true;
    }
    console.log(
      `[Retention] purged ${result.articles} articles, ${result.aggregations} aggregations, ${result.dependents} dependent rows older than ${hours}h${result.vacuumed ? ' (vacuumed)' : ''}`
    );
  }

  return result;
}

/**
 * Register the hourly purge once per process (survives Next.js module reloads).
 */
export function scheduleRetention(getDatabase: () => Database.Database): void {
  const registry = globalThis as typeof globalThis & { [TIMER_KEY]?: NodeJS.Timeout };
  if (registry[TIMER_KEY] || retentionHours() <= 0) return;

  const timer = setInterval(() => {
    try {
      purgeExpired(getDatabase());
    } catch (error) {
      console.error('[Retention] hourly purge failed:', error);
    }
  }, PURGE_INTERVAL_MS);
  timer.unref();
  registry[TIMER_KEY] = timer;
}
