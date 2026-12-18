import { getArticles, inferNewsletter } from './lib/db';
import { fmt, ratio } from './lib/pool';
import { EvalResult, Label, importOptional, mdTable, printTable, readDataset } from './lib/report';

interface JunkLabel {
  articleId: number;
  label: 'junk' | 'real';
  reason: string;
}

export interface JunkCandidateInput {
  title: string;
  url: string | null;
  summary?: string;
  newsletter?: string;
}

interface JunkModule {
  isJunkCandidate?: (c: JunkCandidateInput) => boolean;
}

const PRECISION_GATE = 0.98;
const RECALL_GATE = 0.95;

interface Scored {
  name: string;
  tp: number;
  fp: number;
  fn: number;
  tn: number;
  precision: number | null;
  recall: number | null;
}

function score(name: string, labels: JunkLabel[], predictions: Map<number, boolean>): Scored {
  let tp = 0, fp = 0, fn = 0, tn = 0;
  for (const l of labels) {
    const predicted = predictions.get(l.articleId) ?? false;
    if (l.label === 'junk') {
      if (predicted) tp++;
      else fn++;
    } else if (predicted) fp++;
    else tn++;
  }
  return { name, tp, fp, fn, tn, precision: ratio(tp, tp + fp), recall: ratio(tp, tp + fn) };
}

export async function runE1(label: Label): Promise<EvalResult> {
  const labels = readDataset<JunkLabel[]>('junk-labels.json');
  const rows = await getArticles(labels.map((l) => l.articleId));
  const missing = labels.filter((l) => !rows.has(l.articleId)).map((l) => l.articleId);
  const present = labels.filter((l) => rows.has(l.articleId));

  const scored: Scored[] = [score('no filter', present, new Map())];
  const mod = await importOptional<JunkModule>('@/lib/parsers/junk');
  const filter = mod?.isJunkCandidate;
  const errors: { articleId: number; error: string }[] = [];
  let filterScore: Scored | null = null;
  const misses: { articleId: number; expected: string; reason: string }[] = [];

  if (typeof filter === 'function') {
    const predictions = new Map<number, boolean>();
    for (const l of present) {
      const row = rows.get(l.articleId)!;
      try {
        predictions.set(
          l.articleId,
          filter({
            title: row.title,
            url: row.source_url,
            summary: row.summary,
            newsletter: row.newsletter ?? inferNewsletter(row.source_url) ?? undefined,
          }),
        );
      } catch (err) {
        errors.push({ articleId: l.articleId, error: err instanceof Error ? err.message : String(err) });
      }
      const predicted = predictions.get(l.articleId) ?? false;
      if (predicted !== (l.label === 'junk')) misses.push({ articleId: l.articleId, expected: l.label, reason: l.reason });
    }
    filterScore = score('isJunkCandidate', present, predictions);
    scored.push(filterScore);
  }

  const headers = ['filter', 'TP', 'FP', 'FN', 'TN', 'precision', 'recall'];
  const tableRows = scored.map((s) => [s.name, s.tp, s.fp, s.fn, s.tn, fmt(s.precision), fmt(s.recall)]);
  console.log(`\nE1 junk filter — ${present.length} labeled (${present.filter((l) => l.label === 'junk').length} junk / ${present.filter((l) => l.label === 'real').length} real)${missing.length ? `, ${missing.length} ids missing from DB` : ''}`);
  printTable(headers, tableRows);
  if (!filter) console.log('isJunkCandidate: filter not implemented (@/lib/parsers/junk not found)');

  const familyRecall = new Map<string, { total: number; caught: number }>();
  if (filterScore) {
    const missed = new Set(misses.map((m) => m.articleId));
    for (const l of present) {
      if (l.label !== 'junk') continue;
      const f = familyRecall.get(l.reason) ?? { total: 0, caught: 0 };
      f.total++;
      if (!missed.has(l.articleId)) f.caught++;
      familyRecall.set(l.reason, f);
    }
    if (misses.length) {
      const shown = misses.slice(0, 15).map((m) => `${m.articleId}(${m.expected === 'junk' ? 'FN' : 'FP'}: ${m.reason})`);
      console.log(`misclassified (${misses.length}):`, shown.join(', '), misses.length > 15 ? '… see report' : '');
    }
  }

  const gate = filterScore
    ? (filterScore.precision ?? 0) >= PRECISION_GATE && (filterScore.recall ?? 0) >= RECALL_GATE
      ? 'PASS'
      : 'FAIL'
    : label === 'baseline'
      ? 'N/A'
      : 'FAIL';
  const gateDescription = `precision >= ${PRECISION_GATE} and recall >= ${RECALL_GATE}${filterScore ? '' : '; filter not implemented'}`;
  console.log(`E1 gate: ${gate} (${gateDescription})`);

  const markdown = [
    mdTable(headers, tableRows),
    filter ? '' : '\n`isJunkCandidate` not implemented yet (`@/lib/parsers/junk` missing).',
    familyRecall.size
      ? `\n### Recall by junk family\n\n${mdTable(['family', 'caught', 'total'], [...familyRecall].map(([k, v]) => [k, v.caught, v.total]))}`
      : '',
    misses.length ? `\n### Misclassified\n\n${mdTable(['articleId', 'expected', 'reason'], misses.map((m) => [m.articleId, m.expected, m.reason]))}` : '',
    errors.length ? `\n### Filter errors\n\n${errors.map((e) => `- ${e.articleId}: ${e.error}`).join('\n')}` : '',
  ].join('\n');

  return {
    eval: 'e1',
    label,
    gate,
    gateDescription,
    headline: {
      labeled: present.length,
      junk: present.filter((l) => l.label === 'junk').length,
      real: present.filter((l) => l.label === 'real').length,
      filterImplemented: filter ? 'yes' : 'no',
      precision: filterScore?.precision ?? null,
      recall: filterScore?.recall ?? 0,
      falsePositives: filterScore?.fp ?? 0,
      falseNegatives: filterScore?.fn ?? present.filter((l) => l.label === 'junk').length,
    },
    details: { scores: scored, misses, errors, missingIds: missing, familyRecall: Object.fromEntries(familyRecall) },
    markdown,
  };
}
