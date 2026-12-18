import Database from 'better-sqlite3';
import { expect, test } from '@playwright/test';
import { E2E_DATABASE_PATH } from './database';

type Row = Record<string, unknown> & { id: number };

/** The /api/articles response exactly as the pre-redesign route built it (SELECT * + one feedback lookup per row). */
function legacyArticlesResponse(aggregationId?: number) {
  const db = new Database(E2E_DATABASE_PATH, { readonly: true, fileMustExist: true });
  try {
    const rows = (
      aggregationId === undefined
        ? db.prepare('SELECT * FROM articles ORDER BY newsletter_date DESC').all()
        : db
            .prepare(
              `SELECT a.* FROM articles a JOIN aggregation_articles aa ON a.id = aa.article_id
               WHERE aa.aggregation_id = ? ORDER BY a.newsletter_date DESC`,
            )
            .all(aggregationId)
    ) as Row[];
    const feedback = db.prepare('SELECT * FROM user_feedback WHERE article_id = ?');
    return {
      articles: rows.map((row) => {
        const fb = feedback.get(row.id) as { is_relevant: number } | undefined;
        return { ...row, feedback: fb ? { isRelevant: Boolean(fb.is_relevant) } : null };
      }),
    };
  } finally {
    db.close();
  }
}

test.describe('API contract', () => {
  test('GET /api/aggregation/latest keeps its shape', async ({ request }) => {
    const res = await request.get('/api/aggregation/latest');
    expect(res.status()).toBe(200);
    const body = await res.json();
    expect(Object.keys(body)).toEqual(['aggregation', 'articles']);
    expect(Object.keys(body.aggregation)).toEqual(['id', 'start_date', 'end_date', 'summary', 'insights', 'created_at']);
    expect(Array.isArray(body.articles)).toBe(true);
  });

  test('GET /api/aggregation/latest?id=N returns that report with the same shape', async ({ request }) => {
    const body = await (await request.get('/api/aggregation/latest?id=45')).json();
    expect(Object.keys(body)).toEqual(['aggregation', 'articles']);
    expect(body.aggregation.id).toBe(45);
    expect(body.articles.length).toBeGreaterThan(0);

    const missing = await request.get('/api/aggregation/latest?id=999999');
    expect(missing.status()).toBe(404);
    expect(await missing.json()).toMatchObject({ aggregation: null, articles: [] });

    expect((await request.get('/api/aggregation/latest?id=abc')).status()).toBe(400);
  });

  test('GET /api/articles with no params is byte-identical to the legacy response', async ({ request }) => {
    const res = await request.get('/api/articles');
    expect(res.status()).toBe(200);
    const text = await res.text();
    const body = JSON.parse(text);
    const expected = legacyArticlesResponse();

    expect(Object.keys(body)).toEqual(['articles']);
    expect(body.articles.length).toBe(expected.articles.length);
    expect(body.articles.every((a: Row) => 'feedback' in a)).toBe(true);
    expect(text === JSON.stringify(expected)).toBe(true);
  });

  test('GET /api/articles?aggregationId=45 is byte-identical to the legacy response', async ({ request }) => {
    const text = await (await request.get('/api/articles?aggregationId=45')).text();
    expect(text === JSON.stringify(legacyArticlesResponse(45))).toBe(true);
  });

  test('GET /api/articles?limit=10&lean=1 pages without heavy columns', async ({ request }) => {
    const body = await (await request.get('/api/articles?limit=10&lean=1')).json();
    expect(typeof body.total).toBe('number');
    expect(body.total).toBeGreaterThan(10);
    expect(body.articles).toHaveLength(10);
    for (const article of body.articles) {
      expect(article).not.toHaveProperty('content');
      expect(article).not.toHaveProperty('ai_meta');
      expect(article).toHaveProperty('feedback');
      expect(article.is_junk).toBe(0);
    }

    const next = await (await request.get('/api/articles?limit=10&offset=10&lean=1')).json();
    expect(next.total).toBe(body.total);
    const firstIds = new Set(body.articles.map((a: Row) => a.id));
    expect(next.articles.some((a: Row) => firstIds.has(a.id))).toBe(false);

    const withJunk = await (await request.get('/api/articles?limit=1&includeJunk=1')).json();
    expect(withJunk.total).toBeGreaterThan(body.total);
  });

  test('GET /api/articles without limit omits total', async ({ request }) => {
    const body = await (await request.get('/api/articles?aggregationId=45&lean=1')).json();
    expect(body).not.toHaveProperty('total');
    expect(body.articles.length).toBeGreaterThan(0);
  });

  test('GET /api/aggregations lists reports newest first with versions', async ({ request }) => {
    const body = await (await request.get('/api/aggregations')).json();
    expect(Array.isArray(body.aggregations)).toBe(true);
    expect(body.aggregations.length).toBeGreaterThan(1);
    for (const item of body.aggregations) {
      expect(Object.keys(item).sort()).toEqual(['created_at', 'end_date', 'id', 'start_date', 'version']);
      expect([0, 1, 2]).toContain(item.version);
    }
    const created = body.aggregations.map((a: { created_at: string }) => a.created_at);
    expect([...created].sort().reverse()).toEqual(created);
    expect(body.aggregations.find((a: { id: number }) => a.id === 45)?.version).toBe(1);
    expect(body.aggregations[0].version).toBe(2);
  });
});
