import { ArticleRow, openDb } from './lib/db';
import { judge } from './lib/judge';
import { mapPool, pct, ratio } from './lib/pool';
import { EvalResult, Label, mdTable, printTable } from './lib/report';

const SAMPLE_SIZE = 20;
const FAITHFUL_GATE = 0.9;
const DETAIL_GATE = 0.7;
const CONTENT_CHARS = 12_000;

const JUDGE_SYSTEM = `You audit AI-written article digests for faithfulness.
You receive the scraped article CONTENT, the newsletter BLURB that originally linked to it, and the DIGEST under test.
faithful = true only if every factual claim in the DIGEST is supported by the CONTENT (paraphrase is fine; numbers, names and causal claims must match). List each unsupported or contradicted claim verbatim-short in unsupported_claims.
adds_detail_beyond_blurb = true if the DIGEST contains at least one substantive, content-supported fact (figure, mechanism, named party, consequence) that the BLURB does not already state.
Respond via the structured output.`;

const JUDGE_SCHEMA = {
  type: 'object',
  properties: {
    faithful: { type: 'boolean' },
    unsupported_claims: { type: 'array', items: { type: 'string' } },
    adds_detail_beyond_blurb: { type: 'boolean' },
    justification: { type: 'string', description: 'One or two sentences.' },
  },
  required: ['faithful', 'unsupported_claims', 'adds_detail_beyond_blurb', 'justification'],
  additionalProperties: false,
};

interface Verdict {
  faithful: boolean;
  unsupported_claims: string[];
  adds_detail_beyond_blurb: boolean;
  justification: string;
}

export async function runE4(label: Label): Promise<EvalResult> {
  const db = await openDb();
  const rows = db
    .prepare(
      `SELECT * FROM articles
       WHERE ai_summary IS NOT NULL AND TRIM(ai_summary) != ''
         AND content IS NOT NULL AND LENGTH(content) >= 500
         AND COALESCE(is_junk, 0) = 0
       ORDER BY newsletter_date DESC, id DESC
       LIMIT ?`,
    )
    .all(SAMPLE_SIZE) as ArticleRow[];

  if (rows.length === 0) {
    console.log('\nE4 article summary faithfulness — no digests yet (no articles with both content and ai_summary)');
    console.log('E4 gate: N/A (no digests yet)');
    return {
      eval: 'e4',
      label,
      gate: 'N/A',
      gateDescription: 'no digests yet',
      headline: { evaluated: 0 },
      details: {},
      markdown: 'No digests yet: no article has both `content` and `ai_summary`.',
    };
  }

  const verdicts = await mapPool(rows, 4, (row) =>
    judge<Verdict>({
      system: JUDGE_SYSTEM,
      schema: JUDGE_SCHEMA,
      prompt: `TITLE: ${row.title}\n\nBLURB:\n${row.summary}\n\nDIGEST:\n${row.ai_summary}\n\nCONTENT (first ${CONTENT_CHARS} chars):\n"""\n${(row.content ?? '').slice(0, CONTENT_CHARS)}\n"""`,
    }).catch((err: unknown) => ({ error: err instanceof Error ? err.message : String(err) })),
  );

  const judged = rows
    .map((row, i) => ({ row, v: verdicts[i] }))
    .filter((x): x is { row: ArticleRow; v: Verdict } => !('error' in x.v));
  const faithful = judged.filter((x) => x.v.faithful).length;
  const adds = judged.filter((x) => x.v.adds_detail_beyond_blurb).length;
  const faithfulRate = ratio(faithful, judged.length);
  const addsRate = ratio(adds, judged.length);
  const models = [...new Set(rows.map((r) => r.ai_model ?? 'unknown'))].join(', ');

  const headers = ['digests', 'judged', 'faithful', 'adds detail', 'model(s)'];
  const tableRows = [[rows.length, judged.length, `${faithful} (${pct(faithful, judged.length)})`, `${adds} (${pct(adds, judged.length)})`, models]];
  console.log('\nE4 article summary faithfulness');
  printTable(headers, tableRows);

  const gate = (faithfulRate ?? 0) >= FAITHFUL_GATE && (addsRate ?? 0) >= DETAIL_GATE ? 'PASS' : 'FAIL';
  const gateDescription = `faithful >= ${FAITHFUL_GATE * 100}% and adds detail >= ${DETAIL_GATE * 100}%`;
  console.log(`E4 gate: ${gate} (${gateDescription})`);

  const perArticle = rows.map((row, i) => {
    const v = verdicts[i];
    return 'error' in v
      ? { articleId: row.id, error: v.error }
      : { articleId: row.id, faithful: v.faithful, addsDetail: v.adds_detail_beyond_blurb, unsupportedClaims: v.unsupported_claims, justification: v.justification };
  });

  return {
    eval: 'e4',
    label,
    gate,
    gateDescription,
    headline: { evaluated: judged.length, faithfulRate, addsDetailRate: addsRate },
    details: { perArticle },
    markdown: `${mdTable(headers, tableRows)}\n\n### Per article\n\n${mdTable(
      ['articleId', 'faithful', 'adds detail', 'unsupported claims'],
      perArticle.map((p) =>
        'error' in p ? [p.articleId, 'error', '-', p.error ?? ''] : [p.articleId, String(p.faithful), String(p.addsDetail), p.unsupportedClaims.join('; ') || '-'],
      ),
    )}`,
  };
}
