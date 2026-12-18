import Database from 'better-sqlite3';
import { initializeSchema } from '../lib/db/schema';
import { purgeExpired } from '../lib/db/retention';

function setup(): Database.Database {
  const db = new Database(':memory:');
  initializeSchema(db);
  return db;
}

function insertArticle(db: Database.Database, title: string, createdAtSql: string): number {
  const result = db.prepare(`
    INSERT INTO articles (title, summary, source_url, newsletter_date, created_at)
    VALUES (?, 'summary', ?, '2026-12-01', ${createdAtSql})
  `).run(title, `https://example.com/${encodeURIComponent(title)}`);
  return Number(result.lastInsertRowid);
}

function insertAggregation(db: Database.Database, createdAtSql: string): number {
  const result = db.prepare(`
    INSERT INTO aggregations (start_date, end_date, summary, insights, created_at)
    VALUES ('2026-12-01', '2026-12-07', 'brief', '{}', ${createdAtSql})
  `).run();
  return Number(result.lastInsertRowid);
}

function count(db: Database.Database, table: string): number {
  return (db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n;
}

describe('purgeExpired', () => {
  it('deletes expired articles and aggregations with their dependents and keeps fresh rows', () => {
    const db = setup();
    const oldArticle = insertArticle(db, 'old', "datetime('now', '-25 hours')");
    const freshArticle = insertArticle(db, 'fresh', "datetime('now', '-1 hours')");
    const oldAggregation = insertAggregation(db, "datetime('now', '-30 hours')");
    const freshAggregation = insertAggregation(db, "datetime('now')");

    db.prepare('INSERT INTO aggregation_articles (aggregation_id, article_id) VALUES (?, ?)').run(oldAggregation, freshArticle);
    db.prepare('INSERT INTO aggregation_articles (aggregation_id, article_id) VALUES (?, ?)').run(freshAggregation, oldArticle);
    db.prepare('INSERT INTO aggregation_articles (aggregation_id, article_id) VALUES (?, ?)').run(freshAggregation, freshArticle);

    const oldTopic = Number(db.prepare("INSERT INTO topics (name) VALUES ('old topic')").run().lastInsertRowid);
    const freshTopic = Number(db.prepare("INSERT INTO topics (name) VALUES ('fresh topic')").run().lastInsertRowid);
    db.prepare('INSERT INTO article_topics (article_id, topic_id) VALUES (?, ?)').run(oldArticle, oldTopic);
    db.prepare('INSERT INTO article_topics (article_id, topic_id) VALUES (?, ?)').run(freshArticle, freshTopic);
    db.prepare('INSERT INTO topic_preferences (topic_id, weight) VALUES (?, 1.0)').run(oldTopic);
    db.prepare('INSERT INTO topic_preferences (topic_id, weight) VALUES (?, 1.0)').run(freshTopic);
    db.prepare('INSERT INTO user_feedback (article_id, is_relevant) VALUES (?, 1)').run(oldArticle);
    db.prepare('INSERT INTO user_feedback (article_id, is_relevant) VALUES (?, 1)').run(freshArticle);

    const result = purgeExpired(db, 24);

    expect(result.articles).toBe(1);
    expect(result.aggregations).toBe(1);
    expect(db.prepare('SELECT id FROM articles').all()).toEqual([{ id: freshArticle }]);
    expect(db.prepare('SELECT id FROM aggregations').all()).toEqual([{ id: freshAggregation }]);
    expect(db.prepare('SELECT aggregation_id, article_id FROM aggregation_articles').all()).toEqual([
      { aggregation_id: freshAggregation, article_id: freshArticle },
    ]);
    expect(db.prepare('SELECT topic_id FROM article_topics').all()).toEqual([{ topic_id: freshTopic }]);
    expect(db.prepare('SELECT id FROM topics').all()).toEqual([{ id: freshTopic }]);
    expect(db.prepare('SELECT topic_id FROM topic_preferences').all()).toEqual([{ topic_id: freshTopic }]);
    expect(db.prepare('SELECT article_id FROM user_feedback').all()).toEqual([{ article_id: freshArticle }]);
  });

  it('compares ISO timestamps written by JavaScript against SQLite UTC timestamps', () => {
    const db = setup();
    const old = new Date(Date.now() - 48 * 3600 * 1000).toISOString();
    const fresh = new Date(Date.now() - 3600 * 1000).toISOString();
    insertArticle(db, 'iso-old', `'${old}'`);
    insertArticle(db, 'iso-fresh', `'${fresh}'`);

    purgeExpired(db, 24);

    expect(db.prepare('SELECT title FROM articles').all()).toEqual([{ title: 'iso-fresh' }]);
  });

  it('is disabled when hours is 0', () => {
    const db = setup();
    insertArticle(db, 'old', "datetime('now', '-100 hours')");
    insertAggregation(db, "datetime('now', '-100 hours')");

    const result = purgeExpired(db, 0);

    expect(result.enabled).toBe(false);
    expect(count(db, 'articles')).toBe(1);
    expect(count(db, 'aggregations')).toBe(1);
  });

  it('does nothing when every row is fresh', () => {
    const db = setup();
    insertArticle(db, 'fresh', "datetime('now')");

    const result = purgeExpired(db, 24);

    expect(result.articles + result.aggregations + result.dependents).toBe(0);
    expect(count(db, 'articles')).toBe(1);
  });
});
